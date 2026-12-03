/**
 * Lead Scoring
 *
 * Not part of the Salesforce blueprints: it comes from the research analysis
 * ("Automated lead scoring based on configurable criteria", §4.1). The score
 * is 0–100, computed on the fly from data the app already holds, so it is
 * always current and needs no storage. Every rule and weight lives in
 * LEAD_SCORING_CONFIG below — change the numbers there to re-tune it.
 *
 *   Book size      (max 40)  AUM and GDC tiers
 *   Engagement     (max 35)  lead status + how recently there was activity
 *   Source         (max 15)  referral > group event > campaign
 *   Fit            (max 10)  registration type
 *   Disqualifier             walled-off advisors score 0 (compliance)
 *
 * Grades: A ≥ 75, B ≥ 55, C ≥ 35, else D.
 */

const LEAD_SCORING_CONFIG = {
    aumTiers: [            // [minimum AUM in $, points]
        [500e6, 25], [250e6, 20], [100e6, 15], [50e6, 10], [1, 5]
    ],
    gdcTiers: [            // [minimum GDC in $, points]
        [2e6, 15], [1e6, 12], [500e3, 8], [1, 4]
    ],
    statusPoints: {
        'Assigned - Meeting Scheduled': 20,
        'Assigned - Working': 12,
        'Assigned - Not Working': 4,
        'Assigned - On Hold': 2,
        'Assigned - Pending Info': 2
    },
    recencyTiers: [        // [max days since last activity, points]
        [7, 15], [30, 10], [90, 4]
    ],
    sourcePoints: { referral: 15, groupEvent: 10, campaign: 5, other: 3 },
    registrationPoints: { 'Hybrid': 10, 'RIA': 8, 'Broker-Dealer': 6, 'Insurance': 2 },
    grades: [[75, 'A'], [55, 'B'], [35, 'C'], [0, 'D']],
    closedStatuses: ['Closed', 'Closed - Not Converted', 'Cancelled', 'BD Cancelled']
};

const LeadScoring = {
    config: LEAD_SCORING_CONFIG,

    _tier(value, tiers) {
        for (const [min, pts] of tiers) if (value >= min) return pts;
        return 0;
    },

    _money(v) {
        if (!v) return '$0';
        return v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)}M` : `$${Math.round(v / 1e3)}K`;
    },

    _source(lead) {
        const t = `${lead.primaryLeadSourceType || ''} ${lead.primaryLeadSource || ''}`.toLowerCase();
        if (lead.recruitingReferralID || lead.referralId || t.includes('referral')) return 'referral';
        if (lead.groupEventId || t.includes('event')) return 'groupEvent';
        if (lead.campaignId != null || lead.campaignName) return 'campaign';
        return 'other';
    },

    /**
     * @returns {{score:number, grade:string, closed:boolean, disqualified:string|null,
     *            factors:Array<{label:string, detail:string, points:number, max:number}>}}
     */
    score(lead, person) {
        const c = this.config;
        const closed = c.closedStatuses.includes(lead.leadStatus);

        if (person && person.wallOff) {
            return { score: 0, grade: 'D', closed, disqualified: 'Advisor is walled off (compliance)', factors: [] };
        }

        const aum = person ? Number(person.aum) || 0 : 0;
        const gdc = person ? Number(person.gdc) || 0 : 0;
        const status = this.config.statusPoints[lead.leadStatus] || 0;
        const last = lead.lastActivityDate || lead.createdDate;
        const days = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : Infinity;
        let recency = 0;
        for (const [maxDays, pts] of c.recencyTiers) if (days <= maxDays) { recency = pts; break; }
        const source = this._source(lead);
        const reg = person && person.registrationType;

        const factors = [
            { label: 'AUM', detail: this._money(aum), points: this._tier(aum, c.aumTiers), max: c.aumTiers[0][1] },
            { label: 'GDC (production)', detail: this._money(gdc), points: this._tier(gdc, c.gdcTiers), max: c.gdcTiers[0][1] },
            { label: 'Lead status', detail: lead.leadStatus || '—', points: status, max: Math.max(...Object.values(c.statusPoints)) },
            { label: 'Recent activity', detail: days === Infinity ? 'none' : (days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`), points: recency, max: c.recencyTiers[0][1] },
            { label: 'Source', detail: { referral: 'Referral', groupEvent: 'Group event', campaign: 'Campaign', other: 'Other' }[source], points: c.sourcePoints[source], max: c.sourcePoints.referral },
            { label: 'Registration fit', detail: reg || '—', points: c.registrationPoints[reg] || 0, max: Math.max(...Object.values(c.registrationPoints)) }
        ];
        const score = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
        const grade = c.grades.find(([min]) => score >= min)[1];
        return { score, grade, closed, disqualified: null, factors };
    },

    /** Small badge for tables. */
    badgeHtml(result) {
        const cls = `score-badge score-${result.grade.toLowerCase()}${result.closed ? ' score-closed' : ''}`;
        const title = result.disqualified || `Lead score ${result.score}/100 (grade ${result.grade})`;
        return `<span class="${cls}" title="${title}"><b>${result.grade}</b>${result.score}</span>`;
    },

    /** Breakdown panel for the lead page. */
    panelHtml(result) {
        if (result.disqualified) {
            return `<div class="score-head"><span class="score-big score-d">0</span><div><b>Not eligible</b><div class="score-note">${result.disqualified}</div></div></div>`;
        }
        const rows = result.factors.map(f => `
            <div class="score-row">
                <div class="score-row-label">${f.label}<span>${f.detail}</span></div>
                <div class="score-bar"><i style="width:${f.max ? Math.round(f.points / f.max * 100) : 0}%"></i></div>
                <div class="score-row-pts">${f.points}<span>/${f.max}</span></div>
            </div>`).join('');
        return `
            <div class="score-head">
                <span class="score-big score-${result.grade.toLowerCase()}">${result.score}</span>
                <div><b>Grade ${result.grade}</b><div class="score-note">${result.closed ? 'Lead is closed — score kept for reference' : 'Out of 100 · higher means work it first'}</div></div>
            </div>
            ${rows}`;
    }
};
