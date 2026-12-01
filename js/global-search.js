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
 */
let searchTimeout;
function performGlobalSearch(query) {
    clearTimeout(searchTimeout);

    const resultsDiv = document.getElementById('searchResults');

    if (!query || query.trim().length < 2) {
        resultsDiv.classList.remove('active');
        return;
    }

    searchTimeout = setTimeout(() => {
        const results = {
            leads: [],
            opportunities: [],
            loans: [],
            cases: []
        };

        const lowerQuery = query.toLowerCase();

        // Search Leads
        if (typeof allLeads !== 'undefined' && Array.isArray(allLeads)) {
            allLeads.forEach(lead => {
                if (typeof allProspects !== 'undefined' && Array.isArray(allProspects)) {
                    const prospect = allProspects.find(p => p.id === lead.prospectId);
                    if (prospect) {
                        const name = prospect.name.toLowerCase();
                        const leadNumber = (lead.leadNumber || '').toLowerCase();
                        if (name.includes(lowerQuery) || leadNumber.includes(lowerQuery)) {
                            results.leads.push({
                                id: lead.id,
                                title: prospect.name,
                                meta: `Lead ${lead.leadNumber} • ${lead.status}`,
                                type: 'lead'
                            });
                        }
                    }
                }
            });
        }

        // Search Opportunities
        if (typeof allOpportunities !== 'undefined' && Array.isArray(allOpportunities)) {
            allOpportunities.forEach(opp => {
                const name = (opp.accountName || '').toLowerCase();
                const oppNumber = (opp.opportunityNumber || '').toLowerCase();
                if (name.includes(lowerQuery) || oppNumber.includes(lowerQuery)) {
                    results.opportunities.push({
                        id: opp.id,
                        title: opp.accountName,
                        meta: `Opp ${opp.opportunityNumber} • ${opp.stage}`,
                        type: 'opportunity'
                    });
                }
            });
        }

        // Search Loans
        if (typeof allLoans !== 'undefined' && Array.isArray(allLoans)) {
            allLoans.forEach(loan => {
                const borrowerName = (loan.borrowerName || '').toLowerCase();
                const loanNumber = (loan.loanNumber || '').toLowerCase();
                if (borrowerName.includes(lowerQuery) || loanNumber.includes(lowerQuery)) {
                    results.loans.push({
                        id: loan.id,
                        title: loan.borrowerName,
                        meta: `Loan ${loan.loanNumber} • ${loan.status}`,
                        type: 'loan'
                    });
                }
            });
        }

        // Search Cases
        if (typeof allCases !== 'undefined' && Array.isArray(allCases)) {
            allCases.forEach(caseItem => {
                const candidateName = (caseItem.candidateName || '').toLowerCase();
                const caseNumber = (caseItem.caseNumber || '').toLowerCase();
                if (candidateName.includes(lowerQuery) || caseNumber.includes(lowerQuery)) {
                    results.cases.push({
                        id: caseItem.id,
                        title: caseItem.candidateName,
                        meta: `Case ${caseItem.caseNumber} • ${caseItem.status}`,
                        type: 'case'
                    });
                }
            });
        }

        renderSearchResults(results);
    }, 300);
}

/**
 * Render Search Results
 */
function renderSearchResults(results) {
    const resultsDiv = document.getElementById('searchResults');
    let html = '';

    const totalResults = results.leads.length + results.opportunities.length +
                        results.loans.length + results.cases.length;

    if (totalResults === 0) {
        html = '<div class="search-no-results">No results found</div>';
    } else {
        // Leads
        if (results.leads.length > 0) {
            html += '<div class="search-result-section">';
            html += '<div class="search-result-header">Leads</div>';
            results.leads.slice(0, 5).forEach(item => {
                html += `
                    <div class="search-result-item" onclick="navigateToSearchResult('${item.type}', '${item.id}')">
                        <div class="search-result-icon">📋</div>
                        <div class="search-result-content">
                            <div class="search-result-title">${item.title}</div>
                            <div class="search-result-meta">${item.meta}</div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        }

        // Opportunities
        if (results.opportunities.length > 0) {
            html += '<div class="search-result-section">';
            html += '<div class="search-result-header">Opportunities</div>';
            results.opportunities.slice(0, 5).forEach(item => {
                html += `
                    <div class="search-result-item" onclick="navigateToSearchResult('${item.type}', '${item.id}')">
                        <div class="search-result-icon">💰</div>
                        <div class="search-result-content">
                            <div class="search-result-title">${item.title}</div>
                            <div class="search-result-meta">${item.meta}</div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        }

        // Loans
        if (results.loans.length > 0) {
            html += '<div class="search-result-section">';
            html += '<div class="search-result-header">Loans</div>';
            results.loans.slice(0, 5).forEach(item => {
                html += `
                    <div class="search-result-item" onclick="navigateToSearchResult('${item.type}', '${item.id}')">
                        <div class="search-result-icon">🏦</div>
                        <div class="search-result-content">
                            <div class="search-result-title">${item.title}</div>
                            <div class="search-result-meta">${item.meta}</div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        }

        // Cases
        if (results.cases.length > 0) {
            html += '<div class="search-result-section">';
            html += '<div class="search-result-header">Cases</div>';
            results.cases.slice(0, 5).forEach(item => {
                html += `
                    <div class="search-result-item" onclick="navigateToSearchResult('${item.type}', '${item.id}')">
                        <div class="search-result-icon">📂</div>
                        <div class="search-result-content">
                            <div class="search-result-title">${item.title}</div>
                            <div class="search-result-meta">${item.meta}</div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        }
    }

    resultsDiv.innerHTML = html;
    resultsDiv.classList.add('active');
}

/**
 * Navigate to Search Result
 */
function navigateToSearchResult(type, id) {
    document.getElementById('searchResults').classList.remove('active');
    document.getElementById('globalSearch').value = '';

    switch(type) {
        case 'lead':
            viewLeadDetail(id);
            break;
        case 'opportunity':
            viewOpportunityDetail(id);
            break;
        case 'loan':
            viewLoanDetail(id);
            break;
        case 'case':
            viewCaseDetail(id);
            break;
    }
}

// Close search results when clicking outside
document.addEventListener('click', function(e) {
    const searchDiv = document.querySelector('.lightning-search');
    const resultsDiv = document.getElementById('searchResults');
    if (resultsDiv && !searchDiv.contains(e.target)) {
        resultsDiv.classList.remove('active');
    }
});
