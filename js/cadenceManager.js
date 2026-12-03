/**
 * Cadence Management
 *
 * Implements the cadence rules spread across three blueprints:
 *   - campaign-management §8.5  : enroll leads after distribution; re-enroll
 *                                  leads cleared during redistribution
 *   - lead-creation-referral §6.3, §11.2, §11.3 : tracker states and the
 *                                  pause / resume / remove rules
 *   - opportunity-management §8.5 : opportunity insert pauses sibling leads
 *                                  and removes the linked lead; Closed - Lost
 *                                  resumes them (AR and DISAR only)
 *
 * The blueprint treats the outreach engine as external. In this app the
 * engine is simulated: each lead carries a tracker (lead.cadenceTracker) and
 * `processDueSteps()` turns due steps into Tasks (subtype 'Cadence', which the
 * lead-conversion roll-over already leaves behind, lead §12.5).
 *
 * Tracker: { cadenceName, state: Running|Paused|Removed|Completed, enrolledDate,
 *            stepIndex, nextStepDue, steps[], history[] }
 */

class CadenceManager {
    constructor(database) {
        this.db = database;

        // Cadence library (configuration). Steps are day offsets from enrollment.
        this.CADENCES = {
            'Weekly Email + Monthly Call': [
                { day: 0, type: 'Email', subject: 'Introduction email' },
                { day: 7, type: 'Email', subject: 'Weekly update: platform overview' },
                { day: 14, type: 'Email', subject: 'Weekly update: client experience' },
                { day: 21, type: 'Email', subject: 'Weekly update: transition support' },
                { day: 30, type: 'Call', subject: 'Monthly check-in call' }
            ],
            'Bi-weekly Outreach': [
                { day: 0, type: 'Email', subject: 'Introduction email' },
                { day: 3, type: 'Call', subject: 'Intro call' },
                { day: 14, type: 'Email', subject: 'Follow-up: institution partnership' },
                { day: 28, type: 'Call', subject: 'Follow-up call' }
            ],
            'Monthly Executive Briefing': [
                { day: 0, type: 'Email', subject: 'Executive briefing invitation' },
                { day: 30, type: 'Email', subject: 'Monthly executive briefing' },
                { day: 60, type: 'Call', subject: 'Executive follow-up call' }
            ],
            'Quarterly Executive Meeting': [
                { day: 0, type: 'Email', subject: 'Quarterly meeting invitation' },
                { day: 45, type: 'Call', subject: 'Pre-meeting call' },
                { day: 90, type: 'Email', subject: 'Quarterly executive meeting recap' }
            ],
            'Weekly Email Sequence': [
                { day: 0, type: 'Email', subject: 'Introduction email' },
                { day: 7, type: 'Email', subject: 'Weekly email #2' },
                { day: 14, type: 'Email', subject: 'Weekly email #3' },
                { day: 21, type: 'Email', subject: 'Weekly email #4' }
            ],
            'Direct Outreach': [
                { day: 0, type: 'Call', subject: 'Direct outreach call' },
                { day: 2, type: 'Email', subject: 'Follow-up email' },
                { day: 7, type: 'Call', subject: 'Second call attempt' }
            ]
        };
        // Used when a campaign names a cadence that is not in the library.
        this.DEFAULT_STEPS = [
            { day: 0, type: 'Email', subject: 'Introduction email' },
            { day: 2, type: 'Call', subject: 'Intro call' },
            { day: 7, type: 'Email', subject: 'Follow-up email' },
            { day: 14, type: 'Call', subject: 'Follow-up call' },
            { day: 21, type: 'Email', subject: 'Final follow-up' }
        ];

        // Lead status sets (lead blueprint §6.2 — configuration constants).
        this.PAUSE_STATUSES = {
            AR: ['Assigned - On Hold', 'Assigned - Pending Info'],
            DISAR: ['Assigned - On Hold', 'Assigned - Pending Info']
        };
        this.RESUME_STATUSES = ['Assigned - Working']; // same set as LeadManager.RESUME_STATUSES
        this.AMS_STATUS = 'Assigned - Meeting Scheduled';
        // ClosedNotConvertedCancelled; 'Closed' (converted) is included so a
        // converted ISAR lead's tracker stops too (AR/DISAR are also removed by
        // the opportunity coupling, opportunity §8.5).
        this.CLOSED_REMOVE_STATUSES = ['Closed', 'Closed - Not Converted', 'Cancelled', 'BD Cancelled'];
        this.BD_CLOSED_STATUSES = ['Closed', 'Closed - Not Converted', 'Cancelled', 'BD Cancelled'];
        this.REMOVE_TYPES = ['AR', 'ISAR', 'DISAR'];
        this.OPP_COUPLED_TYPES = ['AR', 'DISAR'];
        this.OPP_CLOSED_STAGES = ['Closed - Joined', 'Closed - Lost'];
    }

    // ------------------------------------------------------------ library

    getSteps(cadenceName) {
        if (!cadenceName) return null;
        const key = Object.keys(this.CADENCES).find(k => k.toLowerCase() === String(cadenceName).trim().toLowerCase());
        return (key ? this.CADENCES[key] : this.DEFAULT_STEPS).map(s => ({ ...s }));
    }

    isOpen(lead) {
        return lead && !this.BD_CLOSED_STATUSES.includes(lead.leadStatus);
    }

    hasActiveTracker(lead) {
        const s = lead && lead.cadenceTracker && lead.cadenceTracker.state;
        return s === 'Running' || s === 'Paused';
    }

    // ------------------------------------------------------------ writes

    async _saveTracker(lead, tracker, action, note) {
        tracker.history = tracker.history || [];
        tracker.history.push({ at: new Date().toISOString(), action, note: note || '' });
        lead.cadenceTracker = tracker;
        // Tracker writes must not re-trigger the lead rules.
        await this.db.withHooksSuspended(() => this.db.update('leads', lead));
    }

    _dueDate(enrolledDate, step) {
        const d = new Date(enrolledDate);
        d.setDate(d.getDate() + (step ? step.day : 0));
        return d.toISOString();
    }

    /**
     * Enroll leads in a cadence (campaign §8.5). Idempotent: leads that already
     * have a Running/Paused tracker, are closed, or are flagged "removed" are skipped.
     */
    async enroll(leadIds, cadenceName, note = 'Enrolled after distribution') {
        const steps = this.getSteps(cadenceName);
        if (!steps || !steps.length) return { enrolled: 0, skipped: leadIds.length };
        let enrolled = 0, skipped = 0;
        for (const id of leadIds) {
            const lead = await this.db.get('leads', id).catch(() => null);
            if (!lead || !this.isOpen(lead) || lead.removedFromCadence || this.hasActiveTracker(lead)) { skipped++; continue; }
            const now = new Date().toISOString();
            await this._saveTracker(lead, {
                cadenceName, state: 'Running', enrolledDate: now, stepIndex: 0,
                nextStepDue: this._dueDate(now, steps[0]), steps,
                history: (lead.cadenceTracker && lead.cadenceTracker.history) || []
            }, 'Enrolled', note);
            enrolled++;
        }
        return { enrolled, skipped };
    }

    /** Redistribution keeps the tracker and hands it to the new owner (campaign §8.5). */
    async reassign(leadIds) {
        let count = 0;
        for (const id of leadIds) {
            const lead = await this.db.get('leads', id).catch(() => null);
            if (!lead || !this.hasActiveTracker(lead)) continue;
            await this._saveTracker(lead, lead.cadenceTracker, 'Reassigned', 'Lead redistributed to a new owner');
            count++;
        }
        return count;
    }

    /**
     * One consolidated call (lead §11.3): each action only applies to trackers
     * in the right source state.
     */
    async applyActions({ pauseIds = [], resumeIds = [], removeIds = [] }, reason = '') {
        const result = { paused: 0, resumed: 0, removed: 0 };
        const unique = arr => [...new Set(arr)];
        for (const id of unique(pauseIds)) {
            const lead = await this.db.get('leads', id).catch(() => null);
            if (lead && lead.cadenceTracker && lead.cadenceTracker.state === 'Running') {
                lead.cadenceTracker.state = 'Paused';
                await this._saveTracker(lead, lead.cadenceTracker, 'Paused', reason);
                result.paused++;
            }
        }
        for (const id of unique(resumeIds)) {
            const lead = await this.db.get('leads', id).catch(() => null);
            if (lead && lead.cadenceTracker && lead.cadenceTracker.state === 'Paused') {
                lead.cadenceTracker.state = 'Running';
                // Pick up where it left off: the current step is due now at the earliest.
                const due = new Date(lead.cadenceTracker.nextStepDue || Date.now());
                if (due < new Date()) lead.cadenceTracker.nextStepDue = new Date().toISOString();
                await this._saveTracker(lead, lead.cadenceTracker, 'Resumed', reason);
                result.resumed++;
            }
        }
        for (const id of unique(removeIds)) {
            const lead = await this.db.get('leads', id).catch(() => null);
            if (lead && this.hasActiveTracker(lead)) {
                lead.cadenceTracker.state = 'Removed';
                lead.cadenceTracker.nextStepDue = null;
                await this._saveTracker(lead, lead.cadenceTracker, 'Removed', reason);
                result.removed++;
            }
        }
        return result;
    }

    async _openLeadIdsForAccount(accountId, recordType, excludeIds = []) {
        if (accountId == null) return [];
        const leads = await this.db.getByIndex('leads', 'relatedAccountId', accountId);
        return leads
            .filter(l => l.recordType === recordType && this.isOpen(l) && !excludeIds.includes(l.id))
            .map(l => l.id);
    }

    // ------------------------------------------------------------ rules

    /** Lead after-update rules (lead §11.2 + §11.3). */
    async onLeadWritten({ op, record: lead, old }) {
        if (op !== 'update' || !old) return;
        const type = lead.recordType;
        const newS = lead.leadStatus, oldS = old.leadStatus;
        const statusChanged = newS !== oldS;
        const pauseIds = [], resumeIds = [], removeIds = [];
        let note = '';

        // §11.2 stamp: RemoveFromCadence false → true
        const flagOn = !old.removedFromCadence && !!lead.removedFromCadence;
        const flagOff = !!old.removedFromCadence && !lead.removedFromCadence;

        if (this.PAUSE_STATUSES[type] && lead.relatedAccountId != null && statusChanged) {
            const pauseSet = this.PAUSE_STATUSES[type];
            if (pauseSet.includes(newS) && !pauseSet.includes(oldS)) {
                pauseIds.push(...await this._openLeadIdsForAccount(lead.relatedAccountId, type));
                note = `Lead status changed to "${newS}"`;
            }
            if (this.RESUME_STATUSES.includes(newS) && pauseSet.includes(oldS)) {
                resumeIds.push(...await this._openLeadIdsForAccount(lead.relatedAccountId, type));
                note = `Lead status changed to "${newS}"`;
            }
        }
        if (this.REMOVE_TYPES.includes(type)) {
            if (flagOn) { removeIds.push(lead.id); note = 'Removed from cadence by user'; }
            if (statusChanged && newS === this.AMS_STATUS) { removeIds.push(lead.id); note = 'Meeting scheduled'; }
            if (statusChanged && this.CLOSED_REMOVE_STATUSES.includes(newS) && !this.CLOSED_REMOVE_STATUSES.includes(oldS)) {
                removeIds.push(lead.id); note = `Lead closed ("${newS}")`;
            }
        }

        // Exclusions (§11.3): AMS leads never paused; closed leads never resumed.
        const all = await Promise.all([...new Set([...pauseIds, ...resumeIds])].map(id => this.db.get('leads', id).catch(() => null)));
        const byId = new Map(all.filter(Boolean).map(l => [l.id, l]));
        const pauseFinal = pauseIds.filter(id => (byId.get(id) || {}).leadStatus !== this.AMS_STATUS);
        const resumeFinal = resumeIds.filter(id => this.isOpen(byId.get(id)));

        if (pauseFinal.length || resumeFinal.length || removeIds.length) {
            await this.applyActions({ pauseIds: pauseFinal, resumeIds: resumeFinal, removeIds }, note);
        }

        // Manual re-enroll ("Re-enroll in Cadence" clears the flag): start the
        // campaign's cadence again.
        if (flagOff && this.isOpen(lead) && lead.campaignId != null) {
            const campaign = await this.db.get('campaigns', lead.campaignId).catch(() => null);
            if (campaign && campaign.cadence) {
                const fresh = await this.db.get('leads', lead.id);
                if (fresh && !this.hasActiveTracker(fresh)) {
                    await this.enroll([lead.id], campaign.cadence, 'Re-enrolled by user');
                }
            }
        }
    }

    /** Opportunity coupling (opportunity §8.5; AR and DISAR only). */
    async onOpportunityWritten({ op, record: opp, old }) {
        if (!this.OPP_COUPLED_TYPES.includes(opp.recordType) || opp.account == null || opp.leadId == null) return;
        const type = opp.recordType;

        if (op === 'insert' && !this.OPP_CLOSED_STAGES.includes(opp.stageName)) {
            const pauseIds = await this._openLeadIdsForAccount(opp.account, type, [opp.leadId]);
            await this.applyActions({ pauseIds, removeIds: [opp.leadId] },
                `Opportunity "${opp.name || opp.id}" created`);
        } else if (op === 'update' && old && opp.stageName === 'Closed - Lost' && old.stageName !== 'Closed - Lost') {
            const resumeIds = await this._openLeadIdsForAccount(opp.account, type);
            await this.applyActions({ resumeIds }, `Opportunity "${opp.name || opp.id}" Closed - Lost`);
        }
    }

    // ------------------------------------------------------------ engine (simulated)

    /**
     * Turn due steps into Tasks for the lead owner, one step per lead per run.
     * Runs when the app opens and from the Team page.
     */
    async processDueSteps() {
        const now = new Date();
        const leads = await this.db.getAll('leads');
        let created = 0, completed = 0;
        for (const lead of leads) {
            const t = lead.cadenceTracker;
            if (!t || t.state !== 'Running' || !this.isOpen(lead) || !t.nextStepDue) continue;
            if (new Date(t.nextStepDue) > now) continue;
            const step = t.steps[t.stepIndex];
            if (!step) continue;

            await this.db.add('activities', {
                activityType: 'Task',
                relatedType: 'lead',
                relatedId: lead.id,
                subject: `${step.type}: ${step.subject}`,
                description: `Cadence "${t.cadenceName}" — step ${t.stepIndex + 1} of ${t.steps.length}`,
                activityDate: now.toISOString(),
                dueDate: t.nextStepDue,
                status: 'Open',
                subtype: 'Cadence',
                ownerId: lead.ownerId || null,
                createdDate: now.toISOString()
            });
            created++;

            t.stepIndex++;
            if (t.stepIndex >= t.steps.length) {
                t.state = 'Completed';
                t.nextStepDue = null;
                await this._saveTracker(lead, t, 'Completed', 'All steps issued');
                completed++;
            } else {
                t.nextStepDue = this._dueDate(t.enrolledDate, t.steps[t.stepIndex]);
                await this._saveTracker(lead, t, 'Step issued', `Step ${t.stepIndex} — ${step.subject}`);
            }
        }
        return { created, completed };
    }

    /** Register the rules with the database after-write hooks. */
    register() {
        this.db.onAfterWrite('leads', e => this.onLeadWritten(e));
        this.db.onAfterWrite('opportunities', e => this.onOpportunityWritten(e));
    }
}
