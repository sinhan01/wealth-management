/**
 * Global Search and App Launcher functionality
 */

/**
 * Toggle App Launcher Modal
 */
function toggleAppLauncher() {
    const backdrop = document.getElementById('appLauncherBackdrop');
    const modal = document.getElementById('appLauncherModal');

    if (!backdrop) {
        createAppLauncher();
    } else {
        backdrop.classList.toggle('active');
        modal.classList.toggle('active');
    }
}

/**
 * Create App Launcher Modal
 */
function createAppLauncher() {
    const backdrop = document.createElement('div');
    backdrop.id = 'appLauncherBackdrop';
    backdrop.className = 'app-launcher-backdrop active';
    backdrop.onclick = toggleAppLauncher;

    const modal = document.createElement('div');
    modal.id = 'appLauncherModal';
    modal.className = 'app-launcher-modal active';
    modal.onclick = (e) => e.stopPropagation();

    modal.innerHTML = `
        <div class="app-launcher-header">
            <input type="text" class="app-launcher-search" placeholder="Search apps and items..." oninput="filterAppLauncher(this.value)">
        </div>
        <div class="app-launcher-content">
            <div class="app-launcher-section">
                <h3>Apps</h3>
                <div class="app-launcher-grid" id="appLauncherGrid">
                    <a href="#dashboard" class="app-launcher-item" onclick="navigateFromLauncher('dashboard')">
                        <div class="app-launcher-icon" style="background: #E5F3FF; color: #0070D2;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/>
                                <rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Dashboard</div>
                    </a>
                    <a href="#campaigns" class="app-launcher-item" onclick="navigateFromLauncher('campaigns')">
                        <div class="app-launcher-icon" style="background: #FFE5F0; color: #E83D8C;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Campaigns</div>
                    </a>
                    <a href="#prospects" class="app-launcher-item" onclick="navigateFromLauncher('prospects')">
                        <div class="app-launcher-icon" style="background: #E5F9FF; color: #00A1E0;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                                <path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Prospects</div>
                    </a>
                    <a href="#leads" class="app-launcher-item" onclick="navigateFromLauncher('leads')">
                        <div class="app-launcher-icon" style="background: #FFF4E5; color: #FF9A3C;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                                <polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/>
                                <line x1="16" x2="8" y1="17" y2="17"/><line x1="10" x2="8" y1="9" y2="9"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Leads</div>
                    </a>
                    <a href="#referrals" class="app-launcher-item" onclick="navigateFromLauncher('referrals')">
                        <div class="app-launcher-icon" style="background: #F3E5FF; color: #A864D8;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/>
                                <line x1="12" x2="12" y1="2" y2="15"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Referrals</div>
                    </a>
                    <a href="#opportunities" class="app-launcher-item" onclick="navigateFromLauncher('opportunities')">
                        <div class="app-launcher-icon" style="background: #E5FFE5; color: #4BCA81;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Opportunities</div>
                    </a>
                    <a href="#loans" class="app-launcher-item" onclick="navigateFromLauncher('loans')">
                        <div class="app-launcher-icon" style="background: #FFE5E5; color: #EA001E;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Loans</div>
                    </a>
                    <a href="#cases" class="app-launcher-item" onclick="navigateFromLauncher('cases')">
                        <div class="app-launcher-icon" style="background: #FFE5CC; color: #FF8C00;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Cases</div>
                    </a>
                    <a href="#users" class="app-launcher-item" onclick="navigateFromLauncher('users')">
                        <div class="app-launcher-icon" style="background: #E5E5FF; color: #5867E8;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M18 21a8 8 0 0 0-16 0"/><circle cx="10" cy="8" r="5"/>
                                <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Team</div>
                    </a>
                    <a href="#analytics" class="app-launcher-item" onclick="navigateFromLauncher('analytics')">
                        <div class="app-launcher-icon" style="background: #CCF5FF; color: #00A9CE;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>
                            </svg>
                        </div>
                        <div class="app-launcher-label">Analytics</div>
                    </a>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);
}

/**
 * Navigate from App Launcher
 */
function navigateFromLauncher(view) {
    toggleAppLauncher();
    showView(view);
}

/**
 * Filter App Launcher Items
 */
function filterAppLauncher(query) {
    const items = document.querySelectorAll('.app-launcher-item');
    const lowerQuery = query.toLowerCase();

    items.forEach(item => {
        const label = item.querySelector('.app-launcher-label').textContent.toLowerCase();
        if (label.includes(lowerQuery)) {
            item.style.display = 'flex';
        } else {
            item.style.display = 'none';
        }
    });
}

/**
 * Perform Global Search
 *
 * Searches the records app.js already holds in memory (allLeads,
 * allOpportunities, allLoans, allCases), using the field names those
 * records really have. A person's name comes from allProspects via the
 * record's link: lead.relatedAccountId, opp.account, loan.advisorId,
 * case.accountId. Every word typed must appear somewhere in the record,
 * so "jane smith" or "smith app-1000" both work.
 */
let searchTimeout;
let lastSearchResults = [];

function searchPersonName(personId) {
    if (personId == null || typeof allProspects === 'undefined' || !Array.isArray(allProspects)) return '';
    const p = allProspects.find(x => x.id === personId);
    return p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() : '';
}

function searchEscape(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function searchMatches(words, fields) {
    const haystack = fields.filter(f => f != null && f !== '').join(' ').toLowerCase();
    return words.every(w => haystack.includes(w));
}

function performGlobalSearch(query) {
    clearTimeout(searchTimeout);
    lastSearchResults = [];   // stale results must not open on Enter while typing

    const resultsDiv = document.getElementById('searchResults');

    if (!query || query.trim().length < 2) {
        resultsDiv.classList.remove('active');
        return;
    }

    searchTimeout = setTimeout(() => {
        const words = query.toLowerCase().trim().split(/\s+/);
        const results = { leads: [], opportunities: [], loans: [], cases: [] };

        // Leads: the lead carries its own name copy; fall back to the person
        if (typeof allLeads !== 'undefined' && Array.isArray(allLeads)) {
            allLeads.forEach(lead => {
                const ownName = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
                const personName = searchPersonName(lead.relatedAccountId);
                const title = personName || ownName || `Lead ${lead.id}`;
                if (searchMatches(words, [ownName, personName, lead.email, lead.campaignName, lead.leadStatus, lead.recordType])) {
                    results.leads.push({
                        id: lead.id,
                        title,
                        meta: [lead.leadStatus || lead.status, lead.campaignName].filter(Boolean).join(' • '),
                        type: 'lead'
                    });
                }
            });
        }

        // Opportunities
        if (typeof allOpportunities !== 'undefined' && Array.isArray(allOpportunities)) {
            allOpportunities.forEach(opp => {
                const personName = searchPersonName(opp.account);
                if (searchMatches(words, [opp.name, personName, opp.stageName, opp.recordType])) {
                    results.opportunities.push({
                        id: opp.id,
                        title: opp.name || personName || `Opportunity ${opp.id}`,
                        meta: [personName && personName !== opp.name ? personName : '', opp.stageName, opp.recordType].filter(Boolean).join(' • '),
                        type: 'opportunity'
                    });
                }
            });
        }

        // Loans: loan.name is the application number (e.g. APP-100001)
        if (typeof allLoans !== 'undefined' && Array.isArray(allLoans)) {
            allLoans.forEach(loan => {
                const advisorName = searchPersonName(loan.advisorId);
                if (searchMatches(words, [loan.name, advisorName, loan.status, loan.loanType])) {
                    results.loans.push({
                        id: loan.id,
                        title: advisorName || loan.name || `Loan ${loan.id}`,
                        meta: [advisorName ? loan.name : '', loan.status, loan.loanType].filter(Boolean).join(' • '),
                        type: 'loan'
                    });
                }
            });
        }

        // Cases
        if (typeof allCases !== 'undefined' && Array.isArray(allCases)) {
            allCases.forEach(caseItem => {
                const advisorName = searchPersonName(caseItem.accountId);
                if (searchMatches(words, [caseItem.caseNumber, caseItem.subject, advisorName, caseItem.status, caseItem.caseType])) {
                    results.cases.push({
                        id: caseItem.id,
                        title: advisorName || caseItem.subject || caseItem.caseNumber || `Case ${caseItem.id}`,
                        meta: [caseItem.caseNumber, caseItem.status].filter(Boolean).join(' • '),
                        type: 'case'
                    });
                }
            });
        }

        renderSearchResults(results);
    }, 200);
}

const SEARCH_ICONS = {
    lead: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
    opportunity: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    loan: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
    case: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'
};

/**
 * Render Search Results
 * Results are kept in lastSearchResults and clicked by index, so the
 * record id keeps its real type (IndexedDB keys are numbers).
 */
function renderSearchResults(results) {
    const resultsDiv = document.getElementById('searchResults');
    lastSearchResults = [];
    let html = '';

    const sections = [
        ['Leads', results.leads],
        ['Opportunities', results.opportunities],
        ['Loans', results.loans],
        ['Cases', results.cases]
    ];
    const totalResults = sections.reduce((n, [, items]) => n + items.length, 0);

    if (totalResults === 0) {
        html = '<div class="search-no-results">No results found</div>';
    } else {
        sections.forEach(([label, items]) => {
            if (!items.length) return;
            const more = items.length > 5 ? ` <span class="search-result-more">${items.length}</span>` : '';
            html += '<div class="search-result-section">';
            html += `<div class="search-result-header">${label}${more}</div>`;
            items.slice(0, 5).forEach(item => {
                const index = lastSearchResults.push(item) - 1;
                html += `
                    <div class="search-result-item" onclick="navigateToSearchResult(${index})">
                        <div class="search-result-icon"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${SEARCH_ICONS[item.type]}</svg></div>
                        <div class="search-result-content">
                            <div class="search-result-title">${searchEscape(item.title)}</div>
                            <div class="search-result-meta">${searchEscape(item.meta)}</div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        });
    }

    resultsDiv.innerHTML = html;
    resultsDiv.classList.add('active');
}

/**
 * Navigate to Search Result
 */
function navigateToSearchResult(index) {
    const item = lastSearchResults[index];
    document.getElementById('searchResults').classList.remove('active');
    document.getElementById('globalSearch').value = '';
    if (!item) return;

    switch (item.type) {
        case 'lead':
            viewLeadDetail(item.id);
            break;
        case 'opportunity':
            viewOpportunityDetail(item.id);
            break;
        case 'loan':
            viewLoanDetail(item.id);
            break;
        case 'case':
            viewCaseDetail(item.id);
            break;
    }
}

// Enter opens the first result, Escape closes the list
document.addEventListener('keydown', function(e) {
    if (!e.target || e.target.id !== 'globalSearch') return;
    if (e.key === 'Enter' && lastSearchResults.length) {
        e.preventDefault();
        navigateToSearchResult(0);
    } else if (e.key === 'Escape') {
        document.getElementById('searchResults').classList.remove('active');
    }
});

// Close search results when clicking outside
document.addEventListener('click', function(e) {
    const searchDiv = document.querySelector('.lightning-search');
    const resultsDiv = document.getElementById('searchResults');
    if (resultsDiv && !searchDiv.contains(e.target)) {
        resultsDiv.classList.remove('active');
    }
});
