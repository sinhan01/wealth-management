/**
 * Background automation (record-triggered rules)
 *
 *  1. Group → child field propagation  (opportunity blueprint §9.4)
 *  2. Automatic onboarding-case creation (onboarding-case blueprint §8.4, §8.13)
 *  3. Wall-off banner check              (opportunity blueprint §15.2)
 *  4. Duplicate "BD For" relationship cleanup (opportunity blueprint §15.1)
 *
 * Rules 1 and 2 run from the database after-write hooks (see database.js), so
 * every path that changes an opportunity (edit form, stage gate, group
 * cascade, case back-writes, lead conversion) is covered.
 */

class AutomationManager {
    constructor(database) {
        this.db = database;

        // §9.4 FieldMapping(category='ARGroupOpportunityFieldSync'): group-level
        // fields copied to children. Per-advisor numbers (AUM, GDC, hire date,
        // close date) stay on each child.
        this.GROUP_FIELD_SYNC = [
            'affiliationModel', 'affiliationModelDetails',
            'iTATDate', 'iTATConfidenceRating', 'targetTATDate',
            'offerLetterSent', 'committedToJoin',
            'positionType', 'arTerritory', 'arDivision',
            'startingReasonForMove', 'reasonsForMoveNotes', 'hurdlesForMove', 'hurdleNotes',
            'nextActionSteps'
        ];
        this.propagating = false; // recursion guard (§18 isOpportunityTriggerRunning)

        // §8.13: opportunity types that get onboarding cases (DISAR added per §8.13).
        this.CASE_TYPES_AR = ['AR', 'ISAR', 'DISAR'];
        this.ALTERNATE_MODEL = 'Legacy Brokerage Model';
        this.CASE_CLOSED = ['Transition Complete', 'Withdrawn', 'Closed'];

        // §15.2 WalloffOpportunityTypes (configuration).
        this.WALLOFF_OPP_TYPES = ['AR', 'ISAR', 'DISAR', 'IS'];
        // §15.1: only relationships loaded by the integration are de-duplicated.
        this.INTEGRATION_USER = 'Integration User';
    }

    register() {
        this.db.onAfterWrite('opportunities', e => this.onOpportunityWritten(e));
    }

    async onOpportunityWritten(event) {
        await this.propagateGroupFields(event);
        await this.autoCreateCase(event);
    }

    _notify(message, title) {
        if (typeof toastManager !== 'undefined' && toastManager) toastManager.info(message, title);
    }

    // =================================================================
    // 1. GROUP → CHILD FIELD PROPAGATION (§9.4)
    // =================================================================

    async propagateGroupFields({ op, record: group, old }) {
        if (op !== 'update' || !old || group.recordType !== 'AR Group' || this.propagating) return;

        const same = (a, b) => (a ?? '') === (b ?? '');
        const changed = this.GROUP_FIELD_SYNC.filter(f => !same(group[f], old[f]));
        if (!changed.length) return;

        const all = await this.db.getAll('opportunities');
        const children = all.filter(c => c.parentGroupOpportunity === group.id && c.stageName !== 'Closed - Lost');
        if (!children.length) return;

        this.propagating = true;
        let updated = 0;
        try {
            for (const child of children) {
                changed.forEach(f => { child[f] = group[f] ?? null; });
                child.lastModifiedDate = new Date().toISOString();
                try {
                    await this.db.update('opportunities', child);
                    updated++;
                } catch (e) {
                    console.error('Group field propagation failed for child', child.id, e); // partial success
                }
            }
        } finally {
            this.propagating = false;
        }
        if (updated) {
            this._notify(`Copied ${changed.length} group field(s) to ${updated} child opportunit${updated === 1 ? 'y' : 'ies'}.`, 'Group Updated');
        }
    }

    // =================================================================
    // 2. AUTOMATIC ONBOARDING-CASE CREATION (§8.4, §8.13)
    // =================================================================

    /**
     * Stage + facts → case status, or 'SKIP'.
     *  AR / ISAR / DISAR (§8.4 Variant A):
     *    1 - Discovery, 2 - Solutioning : kit received, or alternate model with a transition partner
     *    3 - Closing, 4 - Committed     : a transition partner or integration manager, or kit received
     *    Closed - Joined                : kit received or alternate model → Transition Complete
     *  IS (§8.3 Variant B): 4 - Committed → Preparing; Closed - Joined → Transition Complete
     *  Closed - Lost never creates a case here; it withdraws an open one (§8.13 cascade).
     */
    mapStageToCaseStatus(opp) {
        const kit = !!opp.kitReceivedDate;
        const alternate = opp.affiliationModel === this.ALTERNATE_MODEL;
        const partner = !!(opp.regionalTransitionPartner || opp.investmentTransitionPartner || opp.integrationManager);
        const stage = opp.stageName;

        if (opp.recordType === 'IS') {
            if (stage === '4 - Committed') return 'Preparing for Onboarding';
            if (stage === 'Closed - Joined') return 'Transition Complete';
            return 'SKIP';
        }
        if (stage === '1 - Discovery' || stage === '2 - Solutioning') {
            return (kit || (alternate && partner)) ? 'Preparing for Onboarding' : 'SKIP';
        }
        if (stage === '3 - Closing' || stage === '4 - Committed') {
            return (partner || kit) ? 'Preparing for Onboarding' : 'SKIP';
        }
        if (stage === 'Closed - Joined') {
            return (kit || alternate) ? 'Transition Complete' : 'SKIP';
        }
        return 'SKIP';
    }

    /** §8.5: Registered unless the TAT dates carry the 2099-12-31 "to be registered" marker. */
    mapCaseType(opp) {
        const marker = '2099-12-31';
        return (String(opp.targetTATDate || '').startsWith(marker) || String(opp.iTATDate || '').startsWith(marker))
            ? 'To Be Registered' : 'Registered';
    }

    async autoCreateCase({ op, record: opp, old }) {
        if (typeof caseManager === 'undefined' || !caseManager) return;
        if (opp.recordType === 'AR Group') return;                          // group parents never get a case
        if (![...this.CASE_TYPES_AR, 'IS'].includes(opp.recordType)) return;

        // Only react when a fact the mapping reads has changed.
        const facts = ['stageName', 'kitReceivedDate', 'affiliationModel', 'regionalTransitionPartner',
                       'investmentTransitionPartner', 'integrationManager'];
        if (op === 'update' && old && facts.every(f => (opp[f] ?? '') === (old[f] ?? ''))) return;

        const existing = await this.db.getByIndex('cases', 'opportunityId', opp.id);

        // Closed - Lost → withdraw open cases (the explicit cascade §8.13 asks for).
        if (opp.stageName === 'Closed - Lost') {
            if (op === 'update' && old && old.stageName !== 'Closed - Lost') {
                for (const c of existing.filter(c => !this.CASE_CLOSED.includes(c.status))) {
                    await caseManager.updateCase(c.id, { status: 'Withdrawn', withdrawnReason: 'Opportunity Closed - Lost' });
                    this._notify(`Case ${c.caseNumber} withdrawn because the opportunity was lost.`, 'Case Withdrawn');
                }
            }
            return;
        }

        // Idempotent: one case per opportunity; never overwrite case-owned fields (§24.1).
        if (existing.length) return;

        const status = this.mapStageToCaseStatus(opp);
        if (status === 'SKIP') return;

        const person = opp.account != null ? await this.db.get('personAccounts', opp.account).catch(() => null) : null;
        const name = person ? `${person.firstName} ${person.lastName}` : (opp.name || 'Advisor');
        // createCase returns the saved record ({ ...case, id }).
        const created = await caseManager.createCase({
            subject: opp.recordType === 'IS' ? `Onboarding - ${name}` : (opp.name || `Onboarding - ${name}`),
            status,
            caseType: this.mapCaseType(opp),
            opportunityId: opp.id,
            accountId: opp.account,
            ownerId: opp.ownerId,
            preferredName: person ? person.firstName : '',
            emailKit: person ? person.email || '' : '',
            targetTATDate: opp.targetTATDate || null
        });
        // Provenance: created by the integration, not by a person (§4.5).
        await this.db.update('cases', { ...created, autoCreated: true, createdBy: 'Onboarding Integration' });
        this._notify(`Onboarding case ${created.caseNumber} created automatically (${status}).`, 'Case Created');
    }

    // =================================================================
    // 3. WALL-OFF BANNER (§15.2)
    // =================================================================

    /**
     * True when the opportunity's account has OTHER opportunities (configured
     * types) with wallOffTriggered = true. Also reports an account-level wall-off.
     */
    getWallOffBanner(opp, opportunities, persons) {
        if (!opp || opp.account == null) return null;
        const others = opportunities.filter(o =>
            o.id !== opp.id && o.account === opp.account &&
            this.WALLOFF_OPP_TYPES.includes(o.recordType) && o.wallOffTriggered === true);
        const person = persons.find(p => p.id === opp.account);
        const accountWalled = !!(person && person.wallOff);
        if (!others.length && !accountWalled) return null;
        return { others, accountWalled, person };
    }

    // =================================================================
    // 4. DUPLICATE "BD FOR" RELATIONSHIP CLEANUP (§15.1)
    // =================================================================

    /**
     * For each advisor, keep the newest integration-loaded "BD For" relationship;
     * mark older ones PriorFirm = 'BD Yes' when a matching "Prior Firm"
     * relationship (same advisor, firm and start date) exists, else 'BD No'.
     * Idempotent: re-running marks the same rows the same way.
     */
    async dedupeBDForRelationships() {
        if (!this.db.db.objectStoreNames.contains('accountRelationships')) {
            return { examined: 0, advisors: 0, kept: 0, marked: [] };
        }
        const rels = await this.db.getAll('accountRelationships');
        const bdFor = rels.filter(r => r.role === 'BD For' && r.createdBy === this.INTEGRATION_USER);
        const priorFirm = rels.filter(r => r.role === 'Prior Firm');

        const byAccount = new Map();
        bdFor.forEach(r => (byAccount.get(r.accountId) || byAccount.set(r.accountId, []).get(r.accountId)).push(r));

        const marked = [];
        let kept = 0;
        for (const [, list] of byAccount) {
            list.sort((a, b) => new Date(b.lastModifiedDate) - new Date(a.lastModifiedDate));
            kept++;
            for (const old of list.slice(1)) {
                const twin = priorFirm.some(p =>
                    p.accountId === old.accountId &&
                    p.relatedAccountName === old.relatedAccountName &&
                    p.startDate === old.startDate);
                const value = twin ? 'BD Yes' : 'BD No';
                if (old.priorFirm !== value) {
                    old.priorFirm = value;
                    old.cleanedDate = new Date().toISOString();
                    await this.db.update('accountRelationships', old);
                }
                marked.push({ ...old, priorFirm: value });
            }
        }
        return { examined: bdFor.length, advisors: byAccount.size, kept, marked };
    }
}
