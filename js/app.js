/**
 * Main Application Logic
 * Modern dashboard with advanced features
 */

let campaignManager;
let leadManager;
let opportunityManager;
let loanManager;
let caseManager;
let cadenceManager;     // cadence enrollment / pause / resume / remove (cadenceManager.js)
let automationManager;  // group propagation, auto cases, wall-off, BD-For cleanup (automation.js)
let currentStep = 1;
let currentCampaignId = null;
let currentLeadId = null;
let currentLoanId = null;
let currentOfferId = null;
let currentCaseId = null;
let filterCounter = 0;
let allUsers = [];
let allCampaigns = [];
let allProspects = [];
let allLeads = [];
let allReferrals = [];
let allOpportunities = [];
let allLoans = [];
let allOffers = [];
let allBorrowers = [];
let allCases = [];
let allExams = [];
let allCaseTeamMembers = [];
let allCaseContactRoles = [];
// Simulated acting-user role for the L3-creation gate (Blueprint §9.2).
// 'Salesperson' would be restricted; 'Manager' can create L3.
let currentUserRole = 'Manager';

/**
 * Initialize the application
 */
async function initApp() {
    try {
        await db.init();
        campaignManager = new CampaignManager(db);
        leadManager = new LeadManager(db);
        opportunityManager = new OpportunityManager(db);
        loanManager = new LoanManager(db);
        caseManager = new CaseManager(db);
        await loanManager.initSequences();
        await caseManager.initSequences();

        // Record-triggered rules (run after every lead / opportunity write)
        cadenceManager = new CadenceManager(db);
        cadenceManager.register();
        automationManager = new AutomationManager(db);
        automationManager.register();
        // Issue any cadence steps that fell due while the app was closed
        try { await cadenceManager.processDueSteps(); } catch (e) { console.error('Cadence step run failed:', e); }

        await loadAllData();
        updateDashboard();
        updateLoadTestDataButton();

        // Show helpful message if database is empty
        if (allProspects.length === 0 && allCampaigns.length === 0) {
            toastManager.info('Database is empty. Click "Load Test Data" in the sidebar to get started!', 'Welcome');
        } else {
            toastManager.success(`Loaded ${allProspects.length} prospects, ${allCampaigns.length} campaigns, ${allLeads.length} leads`, 'Application Ready');
        }
    } catch (error) {
        console.error('Failed to initialize:', error);
        toastManager.error(error.message || 'Failed to initialize application', 'Database Error');
    }
}

/**
 * Update load test data button text
 */
function updateLoadTestDataButton() {
    const btn = document.getElementById('loadTestDataBtn');
    if (btn) {
        if (allProspects.length > 0 || allCampaigns.length > 0) {
            btn.innerHTML = `🔄 Reload Test Data<br><small style="font-size: 10px; opacity: 0.7;">${allProspects.length}P • ${allCampaigns.length}C</small>`;
        } else {
            btn.innerHTML = '🔄 Load Test Data';
        }
    }
}

/**
 * Clear all data from database
 */
async function clearAllData() {
    const existingProspects = await db.getAll('personAccounts');
    const existingCampaigns = await db.getAll('campaigns');

    if (existingProspects.length === 0 && existingCampaigns.length === 0) {
        toastManager.info('Database is already empty');
        return;
    }

    if (!confirm(`⚠️ This will permanently delete:\n\n• ${existingProspects.length} prospects\n• ${existingCampaigns.length} campaigns\n• All leads, referrals, and opportunities\n• All loans, cases, and activities\n• All team members and territory data\n\nThis cannot be undone. Continue?`)) {
        return;
    }

    try {
        await db.clearStore('campaigns');
        await db.clearStore('campaignMembers');
        await db.clearStore('personAccounts');
        await db.clearStore('leads');
        await db.clearStore('referrals');
        await db.clearStore('opportunities');
        await db.clearStore('activities');
        await db.clearStore('territories');
        await db.clearStore('territoryMembers');
        await db.clearStore('users');
        await db.clearStore('loans');
        await db.clearStore('offers');
        await db.clearStore('borrowers');
        await db.clearStore('cases');
        await db.clearStore('examsRequested');
        await db.clearStore('caseTeamMembers');
        await db.clearStore('caseContactRoles');
        if (db.db.objectStoreNames.contains('accountRelationships')) await db.clearStore('accountRelationships');

        await loadAllData();
        updateDashboard();
        updateLoadTestDataButton();

        // Refresh the current view if it's opportunities
        if (currentView === 'opportunities') {
            renderOpportunityList();
        }

        toastManager.success('All data cleared successfully', 'Database Cleared');
    } catch (error) {
        console.error('Failed to clear data:', error);
        toastManager.error('Failed to clear data: ' + error.message);
    }
}

/**
 * Load all data
 */
async function loadAllData() {
    try {
        allCampaigns = await campaignManager.getAllCampaigns();
        allProspects = await db.getAll('personAccounts');
        allLeads = await db.getAll('leads');
        allUsers = await db.getAll('users');
        allReferrals = db.db.objectStoreNames.contains('referrals') ? await db.getAll('referrals') : [];
        allOpportunities = db.db.objectStoreNames.contains('opportunities') ? await db.getAll('opportunities') : [];
        allLoans = db.db.objectStoreNames.contains('loans') ? await db.getAll('loans') : [];
        allOffers = db.db.objectStoreNames.contains('offers') ? await db.getAll('offers') : [];
        allBorrowers = db.db.objectStoreNames.contains('borrowers') ? await db.getAll('borrowers') : [];
        allCases = db.db.objectStoreNames.contains('cases') ? await db.getAll('cases') : [];
        allExams = db.db.objectStoreNames.contains('examsRequested') ? await db.getAll('examsRequested') : [];
        allCaseTeamMembers = db.db.objectStoreNames.contains('caseTeamMembers') ? await db.getAll('caseTeamMembers') : [];
        allCaseContactRoles = db.db.objectStoreNames.contains('caseContactRoles') ? await db.getAll('caseContactRoles') : [];

        updateCounts();
        updateLoadTestDataButton();
    } catch (error) {
        console.error('Failed to load data:', error);
    }
}

/**
 * Update sidebar counts
 */
function updateCounts() {
    document.getElementById('campaignCount').textContent = allCampaigns.length;
    document.getElementById('prospectCount').textContent = allProspects.length;
    document.getElementById('leadCount').textContent = allLeads.length;
    document.getElementById('referralCount').textContent = allReferrals.length;
    document.getElementById('opportunityCount').textContent = allOpportunities.length;
    document.getElementById('loanCount').textContent = allLoans.filter(l => !l.isDistro && !l.isBackend).length;
    document.getElementById('caseCount').textContent = allCases.length;
}

/**
 * Update dashboard metrics
 */
function updateDashboard() {
    // Metrics
    document.getElementById('totalCampaigns').textContent = allCampaigns.length;
    document.getElementById('totalProspects').textContent = allProspects.length;
    document.getElementById('totalLeads').textContent = allLeads.length;

    const conversion = allProspects.length > 0
        ? Math.round((allLeads.length / allProspects.length) * 100)
        : 0;
    document.getElementById('conversionRate').textContent = `${conversion}%`;

    // Pipeline
    renderPipeline();

    // Recent activity
    renderRecentActivity();
}

/**
 * Render campaign pipeline
 */
function renderPipeline(expandedStages = {}) {
    const pipeline = document.getElementById('campaignPipeline');
    const filter = document.getElementById('pipelineFilter').value;

    const filteredCampaigns = filter === 'all'
        ? allCampaigns
        : allCampaigns.filter(c => c.recordType === filter);

    const draft = filteredCampaigns.filter(c => c.status === 'Draft');
    const active = filteredCampaigns.filter(c => c.status === 'Active');
    const closed = filteredCampaigns.filter(c => c.status === 'Closed');

    const renderStage = (campaigns, status, icon, limit) => {
        const isExpanded = expandedStages[status];
        const displayCampaigns = isExpanded ? campaigns : campaigns.slice(0, limit);

        return `
            <div class="pipeline-stage">
                <div class="stage-header">
                    <span>${icon} ${status}</span>
                    <span class="stage-count">${campaigns.length}</span>
                </div>
                <div class="stage-items">
                    ${displayCampaigns.map(c => `
                        <div class="pipeline-item" onclick="viewCampaignDetail(${c.id})">
                            <strong>${c.name}</strong>
                            <div style="font-size: 11px; color: var(--gray-500); margin-top: 4px;">
                                ${c.recordType} • ${c.campaignMemberCount || 0} members
                            </div>
                        </div>
                    `).join('')}
                    ${!isExpanded && campaigns.length > limit ? `
                        <div class="show-more-link" onclick="expandPipelineStage('${status}')">
                            +${campaigns.length - limit} more
                        </div>
                    ` : ''}
                    ${isExpanded && campaigns.length > limit ? `
                        <div class="show-more-link" onclick="collapsePipelineStage('${status}')">
                            Show less
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    };

    pipeline.innerHTML = `
        ${renderStage(draft, 'Draft', '📝', 3)}
        ${renderStage(active, 'Active', '✅', 3)}
        ${renderStage(closed, 'Closed', '🔒', 3)}
    `;
}

// Track expanded stages
let expandedPipelineStages = {};

function expandPipelineStage(stage) {
    expandedPipelineStages[stage] = true;
    renderPipeline(expandedPipelineStages);
}

function collapsePipelineStage(stage) {
    expandedPipelineStages[stage] = false;
    renderPipeline(expandedPipelineStages);
}

/**
 * Render recent activity
 */
function renderRecentActivity() {
    const activityList = document.getElementById('recentActivity');

    const activities = [
        { icon: '🎯', title: 'Campaign Created', description: 'New Q1 2026 campaign launched', time: '2 hours ago' },
        { icon: '📋', title: 'Leads Distributed', description: '25 new leads assigned', time: '5 hours ago' },
        { icon: '✅', title: 'Campaign Activated', description: 'High Net Worth campaign went live', time: '1 day ago' }
    ];

    activityList.innerHTML = activities.map(a => `
        <div class="activity-item">
            <div class="activity-icon">${a.icon}</div>
            <div class="activity-content">
                <div class="activity-title">${a.title}</div>
                <div class="activity-description">${a.description}</div>
                <div class="activity-time">${a.time}</div>
            </div>
        </div>
    `).join('');
}

/**
 * Show view
 */
function showView(viewName, skipNavUpdate = false) {
    // Update nav (only if called from nav click)
    if (!skipNavUpdate) {
        try {
            if (typeof event !== 'undefined' && event && event.target) {
                document.querySelectorAll('.nav-item').forEach(item => {
                    item.classList.remove('active');
                });
                const navItem = event.target.closest('.nav-item');
                if (navItem) {
                    navItem.classList.add('active');
                }
            }
        } catch (e) {
            // Event not available, skip nav update
        }
    }

    // Update views
    document.querySelectorAll('.view').forEach(view => {
        view.classList.remove('active');
    });

    const viewMap = {
        'dashboard': 'dashboardView',
        'campaigns': 'campaignsView',
        'campaignDetail': 'campaignDetailView',
        'prospects': 'prospectsView',
        'leads': 'leadsView',
        'leadDetailView': 'leadDetailView',
        'referrals': 'referralsView',
        'opportunities': 'opportunitiesView',
        'loans': 'loansView',
        'loanDetail': 'loanDetailView',
        'cases': 'casesView',
        'caseDetail': 'caseDetailView',
        'users': 'usersView',
        'analytics': 'analyticsView'
    };

    const targetView = document.getElementById(viewMap[viewName] || viewName);
    if (targetView) {
        targetView.classList.add('active');

        // Load view-specific data
        switch(viewName) {
            case 'campaigns':
                renderCampaignTable();
                break;
            case 'prospects':
                renderProspectTable();
                break;
            case 'leads':
                renderLeadTable();
                break;
            case 'referrals':
                renderReferralTable();
                break;
            case 'opportunities':
                renderOpportunityPipeline();
                renderOpportunityTable();
                break;
            case 'loans':
                renderLoanPipeline();
                renderLoanTable();
                break;
            case 'cases':
                renderCasePipeline();
                renderCaseTable();
                break;
            case 'users':
                renderUserTable();
                break;
        }
    }
}

/**
 * Render campaign table
 */
function renderCampaignTable() {
    const container = document.getElementById('campaignTable');

    if (allCampaigns.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No campaigns yet. Create your first campaign to get started.</div>';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Campaign Name</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th>Members</th>
                    <th>Created</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${allCampaigns.map(campaign => `
                    <tr>
                        <td><strong>${campaign.name}</strong></td>
                        <td><span class="badge badge-${campaign.recordType.toLowerCase()}">${campaign.recordType}</span></td>
                        <td><span class="badge badge-${campaign.status.toLowerCase()}">${campaign.status}</span></td>
                        <td>${campaign.campaignMemberCount || 0}</td>
                        <td>${new Date(campaign.createdDate).toLocaleDateString()}</td>
                        <td class="table-actions">
                            <button class="action-btn" onclick="viewCampaignDetail(${campaign.id})">View</button>
                            <button class="action-btn" onclick="editCampaignAction(${campaign.id})">Edit</button>
                            <button class="action-btn" onclick="deleteCampaignAction(${campaign.id})">Delete</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Filter campaigns
 */
function filterCampaigns() {
    const search = document.getElementById('campaignSearch').value.toLowerCase();
    const status = document.getElementById('campaignStatusFilter').value;
    const channel = document.getElementById('campaignChannelFilter').value;

    const filtered = allCampaigns.filter(c => {
        const matchSearch = c.name.toLowerCase().includes(search);
        const matchStatus = !status || c.status === status;
        const matchChannel = !channel || c.recordType === channel;
        return matchSearch && matchStatus && matchChannel;
    });

    // Re-render with filtered data
    const container = document.getElementById('campaignTable');
    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Campaign Name</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th>Members</th>
                    <th>Created</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${filtered.map(campaign => `
                    <tr>
                        <td><strong>${campaign.name}</strong></td>
                        <td><span class="badge badge-${campaign.recordType.toLowerCase()}">${campaign.recordType}</span></td>
                        <td><span class="badge badge-${campaign.status.toLowerCase()}">${campaign.status}</span></td>
                        <td>${campaign.campaignMemberCount || 0}</td>
                        <td>${new Date(campaign.createdDate).toLocaleDateString()}</td>
                        <td class="table-actions">
                            <button class="action-btn" onclick="viewCampaignDetail(${campaign.id})">View</button>
                            <button class="action-btn" onclick="editCampaignAction(${campaign.id})">Edit</button>
                            <button class="action-btn" onclick="deleteCampaignAction(${campaign.id})">Delete</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Render prospect table
 */
function renderProspectTable() {
    const container = document.getElementById('prospectTable');

    if (allProspects.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No prospects in database. Load test data to get started.</div>';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>CRD</th>
                    <th>Firm</th>
                    <th>AUM</th>
                    <th>GDC</th>
                    <th>State</th>
                </tr>
            </thead>
            <tbody>
                ${allProspects.slice(0, 50).map(p => `
                    <tr>
                        <td><strong>${p.firstName} ${p.lastName}</strong></td>
                        <td>${p.crd}</td>
                        <td>${p.firmName}</td>
                        <td>$${(p.aum / 1000000).toFixed(1)}M</td>
                        <td>$${(p.gdc / 1000).toFixed(0)}K</td>
                        <td>${p.state}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Render lead table
 */
function renderLeadTable() {
    const container = document.getElementById('leadTable');

    if (!container) {
        console.error('Lead table container not found');
        return;
    }

    if (!allLeads || allLeads.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No leads yet. Distribute a campaign to create leads.</div>';
        return;
    }

    // Populate owner filter once
    const ownerFilterEl = document.getElementById('leadOwnerFilter');
    if (ownerFilterEl && ownerFilterEl.options.length <= 1) {
        allUsers.forEach(u => {
            const opt = document.createElement('option');
            opt.value = u.id;
            opt.textContent = u.name;
            ownerFilterEl.appendChild(opt);
        });
    }

    // Apply filters
    const search = (document.getElementById('leadSearch')?.value || '').toLowerCase();
    const statusFilter = document.getElementById('leadStatusFilter')?.value || '';
    const typeFilter = document.getElementById('leadTypeFilter')?.value || '';
    const ownerFilter = document.getElementById('leadOwnerFilter')?.value || '';

    let leads = allLeads.filter(lead => {
        if (statusFilter && lead.leadStatus !== statusFilter) return false;
        if (typeFilter && lead.recordType !== typeFilter) return false;
        if (ownerFilter && String(lead.ownerId) !== ownerFilter) return false;
        if (search) {
            const prospect = allProspects.find(p => p.id === lead.relatedAccountId);
            const hay = `${prospect ? prospect.firstName + ' ' + prospect.lastName + ' ' + prospect.firmName : ''} ${lead.campaignName || ''}`.toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });

    if (leads.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No leads match the current filters.</div>';
        return;
    }

    // Optional sort by lead score (highest first, closed leads last)
    if (document.getElementById('leadSortScore')?.checked) {
        const scoreOf = l => {
            const r = LeadScoring.score(l, allProspects.find(p => p.id === l.relatedAccountId));
            return r.closed ? r.score - 1000 : r.score;
        };
        leads = leads.map(l => [scoreOf(l), l]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    }

    try {
        container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Prospect Name</th>
                    <th>Score</th>
                    <th>Campaign</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Created</th>
                </tr>
            </thead>
            <tbody>
                ${leads.map(lead => {
                    const prospect = allProspects.find(p => p.id === lead.relatedAccountId);
                    const prospectName = prospect ? `${prospect.firstName} ${prospect.lastName}` : `Account ${lead.relatedAccountId}`;
                    const ownerUser = allUsers.find(u => u.id === lead.ownerId);
                    return `
                    <tr onclick="viewLeadDetail(${lead.id})" style="cursor: pointer;">
                        <td>
                            <strong>${prospectName}</strong>
                            ${prospect ? `<br><small style="color: var(--gray-500);">${prospect.firmName}</small>` : ''}
                        </td>
                        <td>${LeadScoring.badgeHtml(LeadScoring.score(lead, prospect))}</td>
                        <td>${lead.campaignName || 'N/A'}</td>
                        <td><span class="badge">${lead.leadStatus}</span></td>
                        <td>${ownerUser ? ownerUser.name : 'Unassigned'}</td>
                        <td>${new Date(lead.createdDate).toLocaleString()}</td>
                    </tr>
                `}).join('')}
            </tbody>
        </table>
    `;
    } catch (error) {
        console.error('Error rendering lead table:', error);
        container.innerHTML = `
            <div style="text-align: center; padding: 60px; color: var(--danger);">
                <strong>Error loading leads</strong>
                <p style="margin-top: 8px;">Check console for details</p>
                <p style="font-size: 12px; color: var(--gray-500);">${error.message}</p>
            </div>
        `;
    }
}

/**
 * Render referral table
 */
function renderReferralTable() {
    const container = document.getElementById('referralTable');

    if (allReferrals.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No referrals yet. Click "New Referral" to create one.</div>';
        return;
    }

    const search = (document.getElementById('referralSearch')?.value || '').toLowerCase();
    const statusFilter = document.getElementById('referralStatusFilter')?.value || '';
    const typeFilter = document.getElementById('referralTypeFilter')?.value || '';

    const referrals = allReferrals.filter(ref => {
        if (statusFilter && ref.referralStatus !== statusFilter) return false;
        if (typeFilter && ref.recordType !== typeFilter) return false;
        if (search) {
            const person = ref.accountName ? allProspects.find(p => p.id === ref.accountName) : null;
            const hay = `${person ? person.firstName + ' ' + person.lastName + ' ' + person.firmName : ''} ${ref.referralEmail || ''} ${ref.recordType}`.toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });

    if (referrals.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No referrals match the current filters.</div>';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Type</th>
                    <th>Referred Person</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Created</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${referrals.map(ref => {
                    const person = ref.accountName ? allProspects.find(p => p.id === ref.accountName) : null;
                    const personName = person ? `${person.firstName} ${person.lastName}` : (ref.referralEmail || 'Unknown');
                    const owner = ref.ownerId ? allUsers.find(u => u.id === ref.ownerId) : null;
                    const statusColors = {
                        'Open': 'badge-draft',
                        'Assigned': 'badge-active',
                        'Closed-Qualified': 'badge-success',
                        'Closed-Unqualified': 'badge-closed'
                    };
                    return `
                    <tr>
                        <td><span class="badge badge-${ref.recordType.toLowerCase()}">${ref.recordType.replace('_', ' ')}</span></td>
                        <td>
                            <strong>${personName}</strong>
                            ${person ? `<br><small style="color: var(--gray-500);">${person.firmName}</small>` : ''}
                        </td>
                        <td><span class="badge ${statusColors[ref.referralStatus] || ''}">${ref.referralStatus}</span></td>
                        <td>${owner ? owner.name : 'Unassigned'}</td>
                        <td>${new Date(ref.createdDate).toLocaleString()}</td>
                        <td class="table-actions">
                            <button class="action-btn" onclick="viewReferralDetail(${ref.id})">View</button>
                        </td>
                    </tr>
                `}).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Render opportunity table with blueprint stages
 */
function renderOpportunityTable() {
    const container = document.getElementById('opportunityTable');

    if (allOpportunities.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No opportunities yet. Convert leads or create new opportunities.</div>';
        return;
    }

    const search = (document.getElementById('opportunitySearch')?.value || '').toLowerCase();
    const stageFilter = document.getElementById('opportunityStageFilter')?.value || '';
    const typeFilter = document.getElementById('opportunityTypeFilter')?.value || '';
    const unhealthyOnly = document.getElementById('showUnhealthyOnly')?.checked || false;

    const opportunities = allOpportunities.filter(opp => {
        if (stageFilter && opp.stageName !== stageFilter) return false;
        if (typeFilter && opp.recordType !== typeFilter) return false;
        if (unhealthyOnly && opp.healthyPipeline !== false) return false;
        if (search) {
            const account = allProspects.find(p => p.id === opp.account);
            const hay = `${opp.name || ''} ${account ? account.firstName + ' ' + account.lastName + ' ' + account.firmName : ''}`.toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });

    if (opportunities.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No opportunities match the current filters.</div>';
        return;
    }

    const stageColors = {
        '1 - Discovery': 'badge-draft',
        '2 - Solutioning': 'badge-active',
        '3 - Closing': 'badge-active',
        '4 - Committed': 'badge-is',
        'Closed - Joined': 'badge-success',
        'Closed - Lost': 'badge-closed'
    };

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Opportunity Name</th>
                    <th>Account</th>
                    <th>Stage</th>
                    <th>Type</th>
                    <th>AUM</th>
                    <th>Owner</th>
                    <th>Close Date</th>
                    <th>Health</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${opportunities.map(opp => {
                    const account = allProspects.find(p => p.id === opp.account);
                    const accountName = account ? `${account.firstName} ${account.lastName}` : `Account ${opp.account}`;
                    const owner = opp.ownerId ? allUsers.find(u => u.id === opp.ownerId) : null;
                    const aum = opp.unverifiedAUM ? `$${(opp.unverifiedAUM / 1000000).toFixed(1)}M` : '-';
                    const healthBadge = opp.healthyPipeline === false
                        ? '<span class="badge" style="background: #fef3c7; color: #92400e;">⚠️ Unhealthy</span>'
                        : '<span style="color: var(--success);">✓</span>';
                    const recordTypeBadge = opp.recordType === 'AR Group' ? 'badge-ar' : `badge-${opp.recordType.toLowerCase()}`;
                    return `
                    <tr>
                        <td>
                            <strong>${opp.name}</strong>
                            ${opp.parentGroupOpportunity ? '<br><small style="color: var(--primary);">↳ Child of Group</small>' : ''}
                        </td>
                        <td>
                            ${accountName}
                            ${account ? `<br><small style="color: var(--gray-500);">${account.firmName}</small>` : ''}
                        </td>
                        <td><span class="badge ${stageColors[opp.stageName] || ''}">${opp.stageName}</span></td>
                        <td><span class="badge ${recordTypeBadge}">${opp.recordType}</span></td>
                        <td style="font-weight: 600; color: var(--success);">${aum}</td>
                        <td>${owner ? owner.name : 'Unassigned'}</td>
                        <td>${opp.closeDate ? new Date(opp.closeDate).toLocaleDateString() : '-'}</td>
                        <td>${healthBadge}</td>
                        <td class="table-actions">
                            <button class="action-btn" onclick="viewOpportunityDetail(${opp.id})">View</button>
                        </td>
                    </tr>
                `}).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Render opportunity pipeline kanban
 */
function renderOpportunityPipeline() {
    const container = document.getElementById('oppPipelineKanban');
    const typeFilter = document.getElementById('oppPipelineFilter')?.value || '';

    const stages = ['1 - Discovery', '2 - Solutioning', '3 - Closing', '4 - Committed', 'Closed - Joined', 'Closed - Lost'];

    let opps = allOpportunities;
    if (typeFilter) {
        opps = opps.filter(o => o.recordType === typeFilter);
    }

    container.innerHTML = stages.map(stage => {
        const stageOpps = opps.filter(o => o.stageName === stage);
        return `
            <div class="opp-pipeline-col">
                <div class="opp-pipeline-col-header">
                    <span>${stage}</span>
                    <span class="count">${stageOpps.length}</span>
                </div>
                ${stageOpps.length === 0 ? '<div style="text-align: center; padding: 20px; color: var(--gray-400); font-size: 12px;">No opportunities</div>' : ''}
                ${stageOpps.map(opp => {
                    const account = allProspects.find(p => p.id === opp.account);
                    const name = account ? `${account.firstName} ${account.lastName}` : opp.name;
                    const aum = opp.unverifiedAUM ? `$${(opp.unverifiedAUM / 1000000).toFixed(1)}M` : '';
                    const unhealthyClass = opp.healthyPipeline === false ? 'unhealthy' : '';
                    return `
                        <div class="opp-pipeline-card ${unhealthyClass}" onclick="viewOpportunityDetail(${opp.id})">
                            <div class="name">${name}</div>
                            <div class="meta">
                                <span class="badge badge-${opp.recordType === 'AR Group' ? 'ar' : opp.recordType.toLowerCase()}" style="font-size: 10px;">${opp.recordType}</span>
                                <span class="aum">${aum}</span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }).join('');
}

/**
 * Render user table
 */
function renderUserTable() {
    const container = document.getElementById('userTable');

    if (allUsers.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 60px; color: var(--gray-500);">No team members yet. Load test data to get started.</div>';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Region</th>
                </tr>
            </thead>
            <tbody>
                ${allUsers.map(user => `
                    <tr>
                        <td><strong>${user.name}</strong></td>
                        <td>${user.email}</td>
                        <td><span class="badge">${user.role}</span></td>
                        <td>${user.region}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Show campaign builder
 */
function showCampaignBuilder() {
    currentStep = 1;
    currentCampaignId = null;
    filterCounter = 0;

    document.getElementById('builderTitle').textContent = 'Create Campaign';
    document.getElementById('editCampaignId').value = '';

    // Reset form
    document.getElementById('builderName').value = '';
    document.getElementById('builderChannel').value = '';
    document.getElementById('builderStatus').value = 'Draft';
    document.getElementById('builderPosition').value = '';
    document.getElementById('builderCadence').value = '';
    document.getElementById('builderFilterLogic').value = '';
    document.getElementById('filterBuilder').innerHTML = '';

    populateParentCampaignOptions();

    // Show builder view
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('campaignBuilderView').classList.add('active');

    updateBuilderStep(1);
    loadUsersForDistribution();
}

/**
 * Populate the Parent Campaign selector with existing campaigns that can still
 * take a child (level < 3). Respects the L3-creation gate (Blueprint §9.2).
 */
function populateParentCampaignOptions(excludeId = null) {
    const sel = document.getElementById('builderParent');
    if (!sel) return;
    const canL3 = campaignManager.canCreateL3(currentUserRole);
    const options = allCampaigns
        .filter(c => c.id !== excludeId && (c.level || 1) < 3)
        .filter(c => canL3 || (c.level || 1) < 2) // restricted roles can't create L3
        .map(c => `<option value="${c.id}">${'— '.repeat((c.level || 1) - 1)}${c.name} (L${c.level || 1}, ${c.recordType})</option>`)
        .join('');
    sel.innerHTML = `<option value="">None — this is a top-level (L1) campaign</option>${options}`;
    onParentCampaignChange();
}

/**
 * Update the level hint when a parent is chosen.
 */
function onParentCampaignChange() {
    const sel = document.getElementById('builderParent');
    const hint = document.getElementById('builderLevelHint');
    if (!sel || !hint) return;
    if (!sel.value) {
        hint.textContent = 'Top-level (L1) campaign. Choose a parent to create an L2 (child) or L3 (grandchild). Max depth is 3.';
        hint.style.color = 'var(--gray-500)';
        return;
    }
    const parent = allCampaigns.find(c => c.id === parseInt(sel.value));
    const childLevel = (parent ? (parent.level || 1) : 1) + 1;
    hint.textContent = `This campaign will be L${childLevel}, a ${childLevel === 2 ? 'child' : 'grandchild'} of "${parent ? parent.name : ''}". Position will cascade from the parent if left blank.`;
    hint.style.color = 'var(--primary)';
}

/**
 * Close campaign builder
 */
function closeCampaignBuilder() {
    showView('campaigns', true);
}

// ============================================================
// SIMPLE CREATE CAMPAIGN MODAL (Blueprint §6 - Separation of Concerns)
// Campaign Creation is SEPARATE from Add Members (§7) and Distribution (§8)
// ============================================================

/**
 * Calculate the hierarchy level of a campaign (L1=1, L2=2, L3=3)
 */
function getCampaignLevel(campaign) {
    if (!campaign.parentId) return 1;
    const parent = allCampaigns.find(c => c.id === campaign.parentId);
    if (!parent || !parent.parentId) return 2;
    return 3;
}

/**
 * Show simple create campaign modal
 */
function showCreateCampaignModal() {
    // Populate parent campaign dropdown
    const parentSelect = document.getElementById('newCampaignParent');
    parentSelect.innerHTML = '<option value="">-- None (L1 Campaign) --</option>';

    // Only allow campaigns at level 1 or 2 as parents (max 3 levels)
    allCampaigns.filter(c => {
        const level = getCampaignLevel(c);
        return level <= 2;  // L1 or L2 can be parents
    }).forEach(c => {
        const level = getCampaignLevel(c);
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${'─'.repeat(level - 1)} ${c.name} (L${level})`;
        parentSelect.appendChild(opt);
    });

    // Set default dates
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('newCampaignStartDate').value = today;

    // Clear form
    document.getElementById('newCampaignName').value = '';
    document.getElementById('newCampaignChannel').value = '';
    document.getElementById('newCampaignStatus').value = 'Planned';  // Blueprint: Planned, In Progress, Closed
    document.getElementById('newCampaignDescription').value = '';
    document.getElementById('newCampaignEndDate').value = '';

    // Clear Position and Cadence (Blueprint fields)
    const positionSelect = document.getElementById('newCampaignPosition');
    if (positionSelect) positionSelect.value = '';
    const cadenceSelect = document.getElementById('newCampaignCadence');
    if (cadenceSelect) cadenceSelect.value = '';

    // Reset modal title to default
    document.querySelector('#createCampaignModal h2').textContent = '➕ Create New Campaign';
    document.querySelector('#createCampaignModal .modal-subtitle').textContent = 'Create a campaign to source and recruit financial advisors';

    document.getElementById('createCampaignModal').style.display = 'flex';
}

/**
 * Close create campaign modal
 */
function closeCreateCampaignModal() {
    document.getElementById('createCampaignModal').style.display = 'none';
}

// =====================================================================
// EDIT CAMPAIGN MODAL FUNCTIONS (Blueprint §4)
// =====================================================================

/**
 * Show Edit Campaign modal - populate fields with current campaign data
 */
async function showEditCampaignModal() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    try {
        const campaign = await campaignManager.getCampaign(currentCampaignId);
        if (!campaign) {
            toastManager.error('Campaign not found');
            return;
        }

        // Populate form fields (using Modal suffix as per HTML IDs)
        document.getElementById('editCampaignModalId').value = campaign.id;
        document.getElementById('editCampaignModalName').value = campaign.name || '';
        document.getElementById('editCampaignModalChannel').value = campaign.recordType || '';
        document.getElementById('editCampaignModalStatus').value = campaign.status || 'Planned';
        document.getElementById('editCampaignModalPosition').value = campaign.position || '';
        document.getElementById('editCampaignModalCadence').value = campaign.cadence || '';
        document.getElementById('editCampaignModalStartDate').value = campaign.startDate || '';
        document.getElementById('editCampaignModalEndDate').value = campaign.endDate || '';
        document.getElementById('editCampaignModalDescription').value = campaign.description || '';

        // Update subtitle
        document.getElementById('editCampaignSubtitle').textContent = `Editing: ${campaign.name}`;

        // Populate parent dropdown (exclude self and descendants to prevent cycles)
        const parentSelect = document.getElementById('editCampaignModalParent');
        parentSelect.innerHTML = '<option value="">-- No Parent (L1) --</option>';

        const descendantIds = getDescendantIds(campaign.id);
        allCampaigns.forEach(c => {
            if (c.id !== campaign.id && !descendantIds.includes(c.id)) {
                const level = getCampaignLevel(c);
                if (level < 3) { // Can only be parent if L1 or L2
                    parentSelect.innerHTML += `<option value="${c.id}" ${c.id === campaign.parentId ? 'selected' : ''}>${'—'.repeat(level - 1)} ${c.name} (L${level})</option>`;
                }
            }
        });

        document.getElementById('editCampaignModal').style.display = 'flex';
    } catch (error) {
        console.error('Error loading campaign for edit:', error);
        toastManager.error('Failed to load campaign details');
    }
}

/**
 * Close Edit Campaign modal
 */
function closeEditCampaignModal() {
    document.getElementById('editCampaignModal').style.display = 'none';
}

/**
 * Save edited campaign
 */
async function saveEditCampaign() {
    const idStr = document.getElementById('editCampaignModalId').value;
    const id = idStr ? parseInt(idStr, 10) : null;  // Parse to integer for IndexedDB
    const name = document.getElementById('editCampaignModalName').value.trim();
    const channel = document.getElementById('editCampaignModalChannel').value;
    const status = document.getElementById('editCampaignModalStatus').value;
    const position = document.getElementById('editCampaignModalPosition').value;
    const cadence = document.getElementById('editCampaignModalCadence').value;
    const parentIdStr = document.getElementById('editCampaignModalParent').value;
    const parentId = parentIdStr ? parseInt(parentIdStr, 10) : null;  // Parse to integer for IndexedDB
    const startDate = document.getElementById('editCampaignModalStartDate').value;
    const endDate = document.getElementById('editCampaignModalEndDate').value;
    const description = document.getElementById('editCampaignModalDescription').value.trim();

    if (!name) {
        toastManager.error('Please enter a campaign name');
        return;
    }

    // Validate level constraint if changing parent
    if (parentId) {
        const parent = allCampaigns.find(c => c.id === parentId);
        if (parent) {
            const parentLevel = getCampaignLevel(parent);
            if (parentLevel >= 3) {
                toastManager.error('Cannot set parent to an L3 campaign (max 3 levels)');
                return;
            }
        }
    }

    try {
        await campaignManager.updateCampaign(id, {
            name,
            recordType: channel,
            status,
            position,
            cadence,
            parentId,
            startDate: startDate || null,
            endDate: endDate || null,
            description
        });

        await loadAllData();
        closeEditCampaignModal();
        toastManager.success('Campaign updated successfully');

        // Refresh detail view
        await viewCampaignDetail(id);
    } catch (error) {
        console.error('Error updating campaign:', error);
        toastManager.error('Failed to update campaign: ' + error.message);
    }
}

/**
 * Get all descendant campaign IDs (to prevent circular parent references)
 */
function getDescendantIds(campaignId) {
    const descendants = [];
    const findChildren = (parentId) => {
        const children = allCampaigns.filter(c => c.parentId === parentId);
        children.forEach(child => {
            descendants.push(child.id);
            findChildren(child.id);
        });
    };
    findChildren(campaignId);
    return descendants;
}

// =====================================================================
// RECRUITER PICKER MODAL FUNCTIONS (Blueprint §8, §9.1)
// =====================================================================

let selectedRecruiters = [];

/**
 * Open Recruiter Picker modal with role-based filtering
 */
async function openRecruiterPicker() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    const campaign = await campaignManager.getCampaign(currentCampaignId);
    if (!campaign) {
        toastManager.error('Campaign not found');
        return;
    }

    // Determine role types based on channel (Blueprint §9.1)
    const channelRoles = {
        'AR': 'AR_Team_Roles',
        'ISAR': 'ISAR_Team_Roles',
        'DISAR': 'DISAR_Team_Roles',
        'IS': 'IS_Team_Roles'
    };

    const roleFilter = channelRoles[campaign.recordType] || 'AR_Team_Roles';

    // Filter users by role type (simulation - in real app, users would have roleType field)
    const eligibleRecruiters = allUsers.filter(u => {
        // For simulation, we consider all users eligible but would filter by u.roleType === roleFilter
        return true;
    });

    // Reset selections
    selectedRecruiters = [];

    // Build recruiter list (using recruiterPickerGrid as per HTML)
    const container = document.getElementById('recruiterPickerGrid');
    container.innerHTML = eligibleRecruiters.map(user => `
        <div class="recruiter-row" data-user-id="${user.id}">
            <input type="checkbox" class="recruiter-checkbox" data-user-id="${user.id}"
                   onchange="toggleRecruiterSelection(${user.id}, this.checked)">
            <div class="recruiter-info">
                <div class="recruiter-name">${user.name}</div>
                <div class="recruiter-role">${roleFilter.replace('_', ' ')}</div>
            </div>
            <div class="recruiter-percentage">
                <input type="number" min="0" max="100" step="0.1" value="0"
                       class="recruiter-pct-input" data-user-id="${user.id}"
                       oninput="updateRecruiterPickerTotal()" disabled>
                <span>%</span>
            </div>
        </div>
    `).join('');

    updateRecruiterPickerTotal();
    document.getElementById('recruiterPickerModal').style.display = 'flex';
}

/**
 * Toggle recruiter selection
 */
function toggleRecruiterSelection(userId, isSelected) {
    const pctInput = document.querySelector(`.recruiter-pct-input[data-user-id="${userId}"]`);

    if (isSelected) {
        if (!selectedRecruiters.includes(userId)) {
            selectedRecruiters.push(userId);
        }
        pctInput.disabled = false;
    } else {
        selectedRecruiters = selectedRecruiters.filter(id => id !== userId);
        pctInput.value = 0;
        pctInput.disabled = true;
    }

    updateRecruiterPickerTotal();
}

/**
 * Close Recruiter Picker modal
 */
function closeRecruiterPickerModal() {
    document.getElementById('recruiterPickerModal').style.display = 'none';
    selectedRecruiters = [];
}

/**
 * Balance percentages evenly across selected recruiters
 */
function balanceRecruiterDistribution() {
    if (selectedRecruiters.length === 0) {
        toastManager.warning('Please select at least one recruiter');
        return;
    }

    const evenPct = (100 / selectedRecruiters.length).toFixed(1);
    const remainder = 100 - (parseFloat(evenPct) * selectedRecruiters.length);

    selectedRecruiters.forEach((userId, index) => {
        const input = document.querySelector(`.recruiter-pct-input[data-user-id="${userId}"]`);
        if (input) {
            // Add remainder to first recruiter for exact 100%
            const pct = index === 0 ? parseFloat(evenPct) + remainder : parseFloat(evenPct);
            input.value = pct.toFixed(1);
        }
    });

    updateRecruiterPickerTotal();
}

/**
 * Apply recruiter selection to distribution grid
 */
async function applyRecruiterSelection() {
    if (selectedRecruiters.length === 0) {
        toastManager.warning('Please select at least one recruiter');
        return;
    }

    // Calculate total percentage
    let total = 0;
    const distributions = [];

    selectedRecruiters.forEach(userId => {
        const input = document.querySelector(`.recruiter-pct-input[data-user-id="${userId}"]`);
        const pct = parseFloat(input?.value) || 0;
        total += pct;
        if (pct > 0) {
            distributions.push({ userId, percentage: pct });
        }
    });

    if (Math.abs(total - 100) > 0.1) {
        toastManager.error(`Distribution must total exactly 100%. Current: ${total.toFixed(1)}%`);
        return;
    }

    // Update the detail distribution grid
    const grid = document.getElementById('detailDistributionGrid');
    grid.innerHTML = distributions.map(d => {
        const user = allUsers.find(u => u.id === d.userId);
        return `
            <div class="distribution-row">
                <div class="user-info">
                    <div class="user-avatar">${user?.name?.charAt(0) || '?'}</div>
                    <div class="user-details">
                        <strong>${user?.name || 'Unknown'}</strong>
                    </div>
                </div>
                <div class="percentage-input">
                    <input type="number" min="0" max="100" step="0.1" value="${d.percentage}"
                           data-user-id="${d.userId}"
                           onchange="updateDistributionTotal()"> %
                </div>
            </div>
        `;
    }).join('');

    closeRecruiterPickerModal();
    updateDistributionTotal();
    toastManager.success(`Selected ${distributions.length} recruiters for distribution`);
}

/**
 * Update total percentage display in Recruiter Picker
 */
function updateRecruiterPickerTotal() {
    const inputs = document.querySelectorAll('.recruiter-pct-input:not(:disabled)');
    let total = 0;
    inputs.forEach(input => {
        total += parseFloat(input.value) || 0;
    });

    const totalEl = document.getElementById('recruiterPickerTotal');
    if (totalEl) {
        totalEl.textContent = `${total.toFixed(1)}%`;
        totalEl.style.color = Math.abs(total - 100) < 0.1 ? 'var(--success)' :
                              total > 100 ? 'var(--danger)' : 'var(--warning)';
    }
}

// =====================================================================
// CLOSE CAMPAIGN MODAL FUNCTIONS (Blueprint §13)
// =====================================================================

/**
 * Show Close Campaign confirmation modal with impact preview
 */
async function showCloseCampaignModal() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    try {
        const campaign = await campaignManager.getCampaign(currentCampaignId);
        if (!campaign) {
            toastManager.error('Campaign not found');
            return;
        }

        if (campaign.status === 'Closed') {
            toastManager.warning('Campaign is already closed');
            return;
        }

        // Get hierarchy impact (Blueprint §13 - closure affects entire hierarchy)
        const hierarchyCampaigns = getHierarchyCampaigns(currentCampaignId);
        const affectedLeads = allLeads.filter(l =>
            hierarchyCampaigns.some(c => c.id === l.campaignId) &&
            leadManager?.OPEN_STATUSES?.includes(l.leadStatus)
        );

        // Build impact summary (campaign name shown in impact div)
        document.getElementById('closeCampaignImpact').innerHTML = `
            <h4 style="margin: 0 0 16px 0; color: var(--gray-800);">📋 Campaign: ${campaign.name}</h4>
            <div class="impact-summary">
                <div class="impact-item">
                    <div class="impact-number">${hierarchyCampaigns.length}</div>
                    <div class="impact-label">Campaign(s) in hierarchy</div>
                </div>
                <div class="impact-item">
                    <div class="impact-number">${affectedLeads.length}</div>
                    <div class="impact-label">Open leads to be cancelled</div>
                </div>
            </div>
            ${hierarchyCampaigns.length > 1 ? `
                <div class="impact-detail">
                    <strong>Campaigns affected:</strong>
                    <ul>
                        ${hierarchyCampaigns.map(c => `<li>${c.name} (${c.status})</li>`).join('')}
                    </ul>
                </div>
            ` : ''}
            <div class="impact-warning">
                <strong>⚠️ Warning:</strong> This action will:
                <ul>
                    <li>Set campaign status to "Closed"</li>
                    <li>Cancel all ${affectedLeads.length} open leads with status "BD Cancelled"</li>
                    <li>Close all child campaigns in the hierarchy</li>
                </ul>
                This action cannot be undone.
            </div>
        `;

        document.getElementById('closeCampaignModal').style.display = 'flex';
    } catch (error) {
        console.error('Error loading close campaign preview:', error);
        toastManager.error('Failed to load campaign details');
    }
}

/**
 * Close the Close Campaign modal
 */
function closeCloseCampaignModal() {
    document.getElementById('closeCampaignModal').style.display = 'none';
}

/**
 * Confirm and execute campaign closure (Blueprint §13)
 */
async function confirmCloseCampaign() {
    if (!currentCampaignId) return;

    try {
        toastManager.info('Closing campaign...', 'Please Wait');

        const result = await campaignManager.closeCampaign(currentCampaignId);

        await loadAllData();
        closeCloseCampaignModal();

        toastManager.success(
            `Campaign closed. ${result.campaignsClosed} campaign(s) and ${result.leadsCancelled} lead(s) affected.`,
            'Campaign Closed'
        );

        await viewCampaignDetail(currentCampaignId);
    } catch (error) {
        console.error('Error closing campaign:', error);
        toastManager.error('Failed to close campaign: ' + error.message);
    }
}

/**
 * Get all campaigns in hierarchy (self + all descendants)
 */
function getHierarchyCampaigns(campaignId) {
    const result = [];
    const campaign = allCampaigns.find(c => c.id === campaignId);
    if (campaign) {
        result.push(campaign);
        const findChildren = (parentId) => {
            const children = allCampaigns.filter(c => c.parentId === parentId);
            children.forEach(child => {
                result.push(child);
                findChildren(child.id);
            });
        };
        findChildren(campaignId);
    }
    return result;
}

// =====================================================================
// REDISTRIBUTION MODAL FUNCTIONS (Blueprint §8.4)
// =====================================================================

let redistributionLeads = [];

/**
 * Show Redistribution modal with lead filtering
 */
async function showRedistributeModal() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    try {
        const campaign = await campaignManager.getCampaign(currentCampaignId);

        // Get leads for this campaign with default status filter (Blueprint §8.4)
        const campaignLeads = allLeads.filter(l => l.campaignId === currentCampaignId);
        redistributionLeads = campaignLeads;

        // Build status filter options
        const statusSelect = document.getElementById('redistributeStatusFilter');
        const uniqueStatuses = [...new Set(campaignLeads.map(l => l.leadStatus))];
        statusSelect.innerHTML = '<option value="">All Statuses</option>' +
            uniqueStatuses.map(s => `<option value="${s}">${s}</option>`).join('');

        // Build owner filter options
        const ownerSelect = document.getElementById('redistributeOwnerFilter');
        const uniqueOwners = [...new Set(campaignLeads.map(l => l.ownerId).filter(Boolean))];
        ownerSelect.innerHTML = '<option value="">All Owners</option>' +
            uniqueOwners.map(oid => {
                const user = allUsers.find(u => u.id === oid);
                return `<option value="${oid}">${user?.name || 'User ' + oid}</option>`;
            }).join('');

        // Apply default filter: "Assigned - Not Working" or "Assigned - Working" (Blueprint §8.4)
        filterRedistributeLeads();

        // Build recruiter selection for new distribution
        const recruiterGrid = document.getElementById('redistributeRecruiterGrid');
        recruiterGrid.innerHTML = allUsers.map(user => `
            <div class="redistribution-recruiter-row">
                <div class="recruiter-info">
                    <div class="user-avatar">${user.name.charAt(0)}</div>
                    <span>${user.name}</span>
                </div>
                <div class="percentage-input">
                    <input type="number" min="0" max="100" step="0.1" value="0"
                           class="redistribute-pct-input" data-user-id="${user.id}"
                           onchange="updateRedistributeModalTotal()"> %
                </div>
            </div>
        `).join('');

        updateRedistributeModalTotal();
        document.getElementById('redistributeModal').style.display = 'flex';
    } catch (error) {
        console.error('Error loading redistribute modal:', error);
        toastManager.error('Failed to load redistribution interface');
    }
}

/**
 * Close Redistribution modal
 */
function closeRedistributeModal() {
    document.getElementById('redistributeModal').style.display = 'none';
    redistributionLeads = [];
}

/**
 * Filter leads in redistribution modal
 */
function filterRedistributeLeads() {
    const statusFilter = document.getElementById('redistributeStatusFilter')?.value;
    const ownerFilter = document.getElementById('redistributeOwnerFilter')?.value;

    const campaignLeads = allLeads.filter(l => l.campaignId === currentCampaignId);

    let filtered = campaignLeads;

    if (statusFilter) {
        filtered = filtered.filter(l => l.leadStatus === statusFilter);
    }

    if (ownerFilter) {
        filtered = filtered.filter(l => l.ownerId === parseInt(ownerFilter));
    }

    // Default filter: only redistributable statuses (Blueprint §8.4)
    if (!statusFilter && !ownerFilter) {
        const redistributableStatuses = ['Assigned - Not Working', 'Assigned - Working'];
        filtered = filtered.filter(l => redistributableStatuses.includes(l.leadStatus));
    }

    redistributionLeads = filtered;
    renderRedistributeLeadsList(filtered);
}

/**
 * Render leads list in redistribution modal
 */
function renderRedistributeLeadsList(leads) {
    const container = document.getElementById('redistributeLeadsTable');

    if (leads.length === 0) {
        container.innerHTML = '<p class="empty-message">No leads match the current filters</p>';
        document.getElementById('redistributeSelectedCount').textContent = '0 selected';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th style="width: 40px;"><input type="checkbox" id="leadSelectAllCheckbox" onchange="toggleSelectAllRedistributeLeads()"></th>
                    <th>Prospect</th>
                    <th>Status</th>
                    <th>Owner</th>
                </tr>
            </thead>
            <tbody>
                ${leads.map(lead => {
                    const prospect = allProspects.find(p => p.id === lead.relatedAccountId);
                    const owner = allUsers.find(u => u.id === lead.ownerId);
                    return `
                        <tr>
                            <td><input type="checkbox" class="redistribute-lead-checkbox" data-lead-id="${lead.id}" onchange="updateRedistributeSelectedCount()"></td>
                            <td><strong>${prospect ? prospect.firstName + ' ' + prospect.lastName : 'Lead ' + lead.id}</strong></td>
                            <td><span class="badge">${lead.leadStatus}</span></td>
                            <td>${owner?.name || 'Unassigned'}</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;

    updateRedistributeSelectedCount();
}

/**
 * Update selected count display
 */
function updateRedistributeSelectedCount() {
    const checked = document.querySelectorAll('.redistribute-lead-checkbox:checked').length;
    document.getElementById('redistributeSelectedCount').textContent = `${checked} selected`;
}

/**
 * Toggle select all leads in redistribution
 */
function toggleSelectAllRedistributeLeads() {
    const selectAll = document.getElementById('selectAllRedistributeLeads');
    const checkboxes = document.querySelectorAll('.redistribute-lead-checkbox');
    checkboxes.forEach(cb => cb.checked = selectAll.checked);
}

/**
 * Update total percentage in redistribution modal
 */
function updateRedistributeModalTotal() {
    const inputs = document.querySelectorAll('.redistribute-pct-input');
    let total = 0;
    inputs.forEach(input => {
        total += parseFloat(input.value) || 0;
    });

    const totalEl = document.getElementById('redistributeTotal');
    if (totalEl) {
        totalEl.textContent = `${total.toFixed(1)}%`;
        totalEl.style.color = Math.abs(total - 100) < 0.1 ? 'var(--success)' :
                              total > 100 ? 'var(--danger)' : 'var(--warning)';
    }
}

/**
 * Balance redistribute recruiter percentages evenly
 */
function balanceRedistributeRecruiterDistribution() {
    const inputs = document.querySelectorAll('.redistribute-pct-input');
    if (inputs.length === 0) {
        toastManager.warning('No recruiters available');
        return;
    }

    const evenPct = (100 / inputs.length).toFixed(1);
    const remainder = 100 - (parseFloat(evenPct) * inputs.length);

    inputs.forEach((input, index) => {
        // Add remainder to first recruiter for exact 100%
        const pct = index === 0 ? parseFloat(evenPct) + remainder : parseFloat(evenPct);
        input.value = pct.toFixed(1);
    });

    updateRedistributeModalTotal();
}

/**
 * Preview redistribution (shows what will happen)
 */
async function previewRedistribution() {
    const selectedCheckboxes = document.querySelectorAll('.redistribute-lead-checkbox:checked');
    if (selectedCheckboxes.length === 0) {
        toastManager.warning('Please select leads to redistribute');
        return;
    }

    const selectedLeadIds = Array.from(selectedCheckboxes).map(cb => parseInt(cb.dataset.leadId));
    const inputs = document.querySelectorAll('.redistribute-pct-input');
    const total = Array.from(inputs).reduce((sum, input) => sum + (parseFloat(input.value) || 0), 0);

    if (Math.abs(total - 100) > 0.1) {
        toastManager.warning(`Distribution must total exactly 100%. Current: ${total.toFixed(1)}%`);
        return;
    }

    // Collect new percentages
    const newPercentages = [];
    inputs.forEach(input => {
        const pct = parseFloat(input.value) || 0;
        if (pct > 0) {
            const userId = parseInt(input.dataset.userId);
            const user = allUsers.find(u => u.id === userId);
            newPercentages.push({ userId, user, percentage: pct });
        }
    });

    // Calculate quotas using Blueprint algorithm
    const quotas = campaignManager.calculateQuotasBlueprint(selectedLeadIds.length, newPercentages);

    // Show preview section
    document.getElementById('redistributePreviewSection').style.display = 'block';
    const previewContainer = document.getElementById('redistributePreviewContent');
    previewContainer.innerHTML = `
        <div class="preview-box">
            <h4>📊 Redistribution Preview</h4>
            <p><strong>${selectedLeadIds.length}</strong> leads will be redistributed to <strong>${newPercentages.length}</strong> recruiters:</p>
            <table class="preview-table">
                <thead>
                    <tr><th>Recruiter</th><th>Percentage</th><th>Lead Count</th></tr>
                </thead>
                <tbody>
                    ${newPercentages.map(p => `
                        <tr>
                            <td>${p.user?.name || 'Unknown'}</td>
                            <td>${p.percentage}%</td>
                            <td>${quotas[p.userId] || 0}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

/**
 * Execute redistribution from modal
 */
async function executeRedistributionModal() {
    const selectedCheckboxes = document.querySelectorAll('.redistribute-lead-checkbox:checked');
    if (selectedCheckboxes.length === 0) {
        toastManager.error('Please select leads to redistribute');
        return;
    }

    const selectedLeadIds = Array.from(selectedCheckboxes).map(cb => parseInt(cb.dataset.leadId));
    const inputs = document.querySelectorAll('.redistribute-pct-input');
    const total = Array.from(inputs).reduce((sum, input) => sum + (parseFloat(input.value) || 0), 0);

    if (Math.abs(total - 100) > 0.1) {
        toastManager.error(`Distribution must total exactly 100%. Current: ${total.toFixed(1)}%`);
        return;
    }

    if (!confirm(`⚠️ Redistribute ${selectedLeadIds.length} leads?\n\nThis will reassign the selected leads to new owners based on the percentages you specified.\n\nContinue?`)) {
        return;
    }

    try {
        toastManager.info('Redistributing leads...', 'Please Wait');

        // Collect new percentages
        const newPercentages = [];
        inputs.forEach(input => {
            const pct = parseFloat(input.value) || 0;
            if (pct > 0) {
                newPercentages.push({
                    userId: parseInt(input.dataset.userId),
                    percentage: pct
                });
            }
        });

        const result = await campaignManager.redistributeCampaign(selectedLeadIds, newPercentages);

        await loadAllData();
        closeRedistributeModal();

        toastManager.success(
            `Redistributed ${result.redistributed} of ${result.total} leads`,
            'Redistribution Complete'
        );

        await viewCampaignDetail(currentCampaignId);
    } catch (error) {
        console.error('Redistribution error:', error);
        toastManager.error('Failed to redistribute: ' + error.message);
    }
}

/**
 * Create a child campaign from the current campaign (pre-fills parent)
 */
function createChildCampaign() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    const parentCampaign = allCampaigns.find(c => c.id === currentCampaignId);
    if (!parentCampaign) {
        toastManager.error('Campaign not found');
        return;
    }

    const parentLevel = getCampaignLevel(parentCampaign);
    if (parentLevel >= 3) {
        toastManager.warning('Cannot create child of an L3 campaign (max 3 levels)');
        return;
    }

    // Open the create modal
    showCreateCampaignModal();

    // Pre-fill the parent
    document.getElementById('newCampaignParent').value = currentCampaignId;

    // Pre-fill the record type from parent
    if (parentCampaign.recordType) {
        document.getElementById('newCampaignChannel').value = parentCampaign.recordType;
    }

    // Update modal title to indicate child creation
    const childLevel = parentLevel + 1;
    document.querySelector('#createCampaignModal h2').textContent = `➕ Create L${childLevel} Child Campaign`;
    document.querySelector('#createCampaignModal .modal-subtitle').textContent = `Child of: ${parentCampaign.name}`;
}

/**
 * Save new campaign from simple modal
 */
async function saveNewCampaign() {
    const name = document.getElementById('newCampaignName').value.trim();
    const channel = document.getElementById('newCampaignChannel').value;
    const status = document.getElementById('newCampaignStatus').value;
    const parentIdStr = document.getElementById('newCampaignParent').value;
    const parentId = parentIdStr ? parseInt(parentIdStr, 10) : null;  // Parse to integer for IndexedDB
    const startDate = document.getElementById('newCampaignStartDate').value;
    const endDate = document.getElementById('newCampaignEndDate').value;
    const description = document.getElementById('newCampaignDescription').value.trim();
    // Blueprint: Position and Cadence fields
    const position = document.getElementById('newCampaignPosition')?.value || '';
    const cadence = document.getElementById('newCampaignCadence')?.value || '';

    // Validation
    if (!name) {
        toastManager.error('Please enter a campaign name');
        return;
    }
    if (!channel) {
        toastManager.error('Please select a channel');
        return;
    }

    // Check level constraint (max 3 levels)
    if (parentId) {
        const parent = allCampaigns.find(c => c.id === parentId);
        if (parent) {
            const parentLevel = getCampaignLevel(parent);
            if (parentLevel >= 3) {
                toastManager.error('Cannot create more than 3 campaign levels');
                return;
            }
        }
    }

    try {
        const campaign = await campaignManager.createCampaign({
            name,
            recordType: channel, // AR, ISAR, DISAR, IS - called 'channel' in UI
            status,
            parentId,
            startDate: startDate || null,
            endDate: endDate || null,
            description,
            position,  // Blueprint: Position reference
            cadence,   // Blueprint: Cadence for auto-assignment on distribution
            memberCount: 0,
            convertedCount: 0
        });

        // Refresh campaigns list
        allCampaigns = await campaignManager.getAllCampaigns();

        closeCreateCampaignModal();
        toastManager.success(`Campaign "${name}" created successfully!`);

        // Navigate to campaign detail view to add members
        viewCampaignDetail(campaign.id);

    } catch (error) {
        console.error('Error creating campaign:', error);
        toastManager.error('Error creating campaign: ' + error.message);
    }
}

/**
 * Update builder step
 */
function updateBuilderStep(step) {
    currentStep = step;

    // Update step indicators
    document.querySelectorAll('.step').forEach((s, i) => {
        s.classList.remove('active', 'completed');
        if (i + 1 < step) s.classList.add('completed');
        if (i + 1 === step) s.classList.add('active');
    });

    // Update step content
    document.querySelectorAll('.builder-step-content').forEach((c, i) => {
        c.classList.remove('active');
        if (i + 1 === step) c.classList.add('active');
    });

    // Update buttons
    document.getElementById('prevBtn').style.display = step > 1 ? 'block' : 'none';
    document.getElementById('nextBtn').style.display = step < 4 ? 'block' : 'none';
    document.getElementById('saveBtn').style.display = step === 4 ? 'block' : 'none';
    // Distribution is restricted to L2/L3 (child) campaigns. An L1 (no parent)
    // only builds the member pool, so hide "Save & Distribute" for it.
    const hasParent = !!document.getElementById('builderParent')?.value;
    document.getElementById('saveDistributeBtn').style.display = (step === 4 && hasParent) ? 'block' : 'none';
    const draftBtn = document.getElementById('saveBtn');
    if (draftBtn && step === 4) draftBtn.textContent = hasParent ? '💾 Save as Draft' : '💾 Save Campaign';
}

/**
 * Next step
 */
function nextStep() {
    if (currentStep < 4) {
        updateBuilderStep(currentStep + 1);

        if (currentStep === 4) {
            renderCampaignReview();
        }
    }
}

/**
 * Previous step
 */
function previousStep() {
    if (currentStep > 1) {
        updateBuilderStep(currentStep - 1);
    }
}

/**
 * Add filter
 */
function addFilter() {
    filterCounter++;
    const container = document.getElementById('filterBuilder');

    const filterRow = document.createElement('div');
    filterRow.className = 'filter-row';
    filterRow.innerHTML = `
        <div class="filter-number">${filterCounter}</div>
        <select class="filter-field">
            <option value="">Select Field</option>
            <option value="aum">AUM</option>
            <option value="gdc">GDC</option>
            <option value="zip">ZIP Code</option>
            <option value="state">State</option>
            <option value="firmName">Firm Name</option>
            <option value="registrationType">Registration Type</option>
        </select>
        <select class="filter-operator">
            <option value="equals">Equals</option>
            <option value="notEquals">Not Equals</option>
            <option value="contains">Contains</option>
            <option value="greaterThan">Greater Than</option>
            <option value="lessThan">Less Than</option>
        </select>
        <input type="text" class="filter-value" placeholder="Value">
        <button class="remove-filter-btn" onclick="this.parentElement.remove(); renumberFilters();">×</button>
    `;

    container.appendChild(filterRow);
}

/**
 * Renumber filters
 */
function renumberFilters() {
    const filters = document.querySelectorAll('.filter-row');
    filters.forEach((filter, index) => {
        filter.querySelector('.filter-number').textContent = index + 1;
    });
    filterCounter = filters.length;
}

// Track filter preview expansion
let filterPreviewExpanded = false;
let cachedFilteredProspects = [];

/**
 * Preview filtered prospects
 */
async function previewFilteredProspects() {
    try {
        // Get filters
        const filters = [];
        document.querySelectorAll('.filter-row').forEach((row, index) => {
            const field = row.querySelector('.filter-field').value;
            const operator = row.querySelector('.filter-operator').value;
            const value = row.querySelector('.filter-value').value;

            if (field && operator && value) {
                filters.push({ field, operator, value });
            }
        });

        if (filters.length === 0) {
            toastManager.warning('Add at least one filter to preview');
            return;
        }

        // Apply filters
        let filtered = [...allProspects];
        filters.forEach(filter => {
            filtered = filtered.filter(person => {
                return campaignManager.evaluateFilter(person, filter);
            });
        });

        cachedFilteredProspects = filtered;
        filterPreviewExpanded = false;
        renderFilterPreview();

        toastManager.success(`Found ${filtered.length} matching prospects`);
    } catch (error) {
        console.error('Preview error:', error);
        toastManager.error('Failed to preview prospects');
    }
}

function renderFilterPreview() {
    const preview = document.getElementById('filterPreview');
    const filtered = cachedFilteredProspects;
    const displayLimit = filterPreviewExpanded ? filtered.length : 5;
    const displayProspects = filtered.slice(0, displayLimit);

    preview.innerHTML = `
        <strong>✅ ${filtered.length} prospects match your criteria</strong>
        <div style="margin-top: 12px; font-size: 13px;">
            ${displayProspects.map(p => `
                <div style="padding: 8px; background: white; border-radius: 6px; margin-bottom: 6px;">
                    ${p.firstName} ${p.lastName} - ${p.firmName} - $${(p.aum / 1000000).toFixed(1)}M AUM
                </div>
            `).join('')}
            ${!filterPreviewExpanded && filtered.length > 5 ? `
                <div class="show-more-link" onclick="expandFilterPreview()">
                    +${filtered.length - 5} more
                </div>
            ` : ''}
            ${filterPreviewExpanded && filtered.length > 5 ? `
                <div class="show-more-link" onclick="collapseFilterPreview()">
                    Show less
                </div>
            ` : ''}
        </div>
    `;
}

function expandFilterPreview() {
    filterPreviewExpanded = true;
    renderFilterPreview();
}

function collapseFilterPreview() {
    filterPreviewExpanded = false;
    renderFilterPreview();
}

/**
 * Load users for distribution
 */
function loadUsersForDistribution() {
    const container = document.getElementById('userDistributionList');

    if (allUsers.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 20px; color: var(--gray-500);">No users available. Load test data first.</div>';
        return;
    }

    container.innerHTML = allUsers.map(user => `
        <div class="distribution-row">
            <div class="user-info">
                <div class="user-avatar">${user.name.charAt(0)}</div>
                <div class="user-details">
                    <strong>${user.name}</strong>
                    <small>${user.role} • ${user.region}</small>
                </div>
            </div>
            <div class="percentage-input">
                <input type="number" min="0" max="100" step="0.1" value="0" data-user-id="${user.id}"
                       oninput="this.value = Math.min(100, Math.max(0, parseFloat(this.value) || 0)); updateDistributionTotal();"
                       onchange="updateDistributionTotal()"> %
            </div>
        </div>
    `).join('');
}

/**
 * Update distribution total
 */
function updateDistributionTotal() {
    const inputs = document.querySelectorAll('.percentage-input input');
    let total = 0;

    inputs.forEach(input => {
        // Ensure value doesn't exceed 100
        let value = parseFloat(input.value) || 0;
        if (value > 100) {
            input.value = 100;
            value = 100;
        }
        if (value < 0) {
            input.value = 0;
            value = 0;
        }
        total += value;
    });

    const totalElement = document.getElementById('totalDistribution');
    const parentDiv = totalElement.parentElement;
    totalElement.textContent = `${total.toFixed(1)}%`;

    // Remove any existing warning
    const existingWarning = document.getElementById('distributionWarning');
    if (existingWarning) {
        existingWarning.remove();
    }

    // Visual feedback
    if (total === 0) {
        totalElement.style.color = 'var(--gray-600)';
        parentDiv.style.background = 'var(--gray-100)';
        parentDiv.style.border = '2px solid var(--gray-300)';
    } else if (total === 100) {
        totalElement.style.color = 'var(--success)';
        parentDiv.style.background = '#d1fae5';
        parentDiv.style.border = '2px solid var(--success)';
        // Add success message
        const successMsg = document.createElement('div');
        successMsg.id = 'distributionWarning';
        successMsg.style.cssText = 'margin-top: 12px; padding: 12px; background: #d1fae5; border-radius: 8px; color: #065f46; font-size: 13px; text-align: center; font-weight: 600;';
        successMsg.innerHTML = '✅ Distribution is valid and ready to save';
        parentDiv.after(successMsg);
    } else if (total > 100) {
        totalElement.style.color = 'var(--danger)';
        parentDiv.style.background = '#fee2e2';
        parentDiv.style.border = '2px solid var(--danger)';
        // Add error message
        const errorMsg = document.createElement('div');
        errorMsg.id = 'distributionWarning';
        errorMsg.style.cssText = 'margin-top: 12px; padding: 12px; background: #fee2e2; border-radius: 8px; color: #991b1b; font-size: 13px; text-align: center; font-weight: 600;';
        errorMsg.innerHTML = `❌ Distribution exceeds 100% by ${(total - 100).toFixed(1)}%`;
        parentDiv.after(errorMsg);
    } else if (total > 0) {
        totalElement.style.color = 'var(--warning)';
        parentDiv.style.background = '#fef3c7';
        parentDiv.style.border = '2px solid var(--warning)';
        // Add warning message
        const warningMsg = document.createElement('div');
        warningMsg.id = 'distributionWarning';
        warningMsg.style.cssText = 'margin-top: 12px; padding: 12px; background: #fef3c7; border-radius: 8px; color: #92400e; font-size: 13px; text-align: center; font-weight: 600;';
        warningMsg.innerHTML = `⚠️ Distribution incomplete: ${(100 - total).toFixed(1)}% remaining`;
        parentDiv.after(warningMsg);
    }
}

/**
 * Balance distribution equally
 */
/**
 * Toggle distribution method (User vs Territory)
 */
function toggleDistributionMethod() {
    const method = document.querySelector('input[name="distributionMethod"]:checked').value;
    const userPanel = document.getElementById('userDistribution');
    const territoryPanel = document.getElementById('territoryDistribution');

    if (method === 'user') {
        userPanel.style.display = 'block';
        territoryPanel.style.display = 'none';
    } else {
        userPanel.style.display = 'none';
        territoryPanel.style.display = 'block';
        // Load territories for distribution
        loadTerritoriesForDistribution();
    }
}

/**
 * Load territories for distribution
 */
async function loadTerritoriesForDistribution() {
    try {
        const territories = await db.getAll('territories');
        const container = document.getElementById('territoryDistributionList');

        if (territories.length === 0) {
            container.innerHTML = '<p style="color: var(--gray-500); text-align: center; padding: 20px;">No territories found. Territory-based distribution requires territories to be set up.</p>';
            return;
        }

        container.innerHTML = territories.map(territory => `
            <div class="distribution-row">
                <div class="user-info">
                    <div class="user-avatar">🗺️</div>
                    <div class="user-details">
                        <strong>${territory.name}</strong>
                        <small>${territory.type} • Code: ${territory.code}</small>
                    </div>
                </div>
                <div class="percentage-input">
                    <input type="number" min="0" max="100" step="1" value="0"
                           data-territory-id="${territory.id}"
                           oninput="this.value = Math.min(100, Math.max(0, parseFloat(this.value) || 0)); updateDistributionTotal();"
                           onchange="updateDistributionTotal()"> %
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Failed to load territories:', error);
        toastManager.error('Failed to load territories');
    }
}

function balanceDistribution() {
    const inputs = document.querySelectorAll('.percentage-input input');
    const perUser = Math.floor(100 / inputs.length);
    const remainder = 100 % inputs.length;

    inputs.forEach((input, index) => {
        input.value = perUser + (index < remainder ? 1 : 0);
    });

    updateDistributionTotal();
    toastManager.success('Distribution balanced equally');
}

/**
 * Calculate smart distribution with load balancing
 */
function calculateSmartDistribution(totalProspects, userPercentages) {
    const distribution = [];
    let allocated = 0;

    // Step 1: Calculate base allocation (floor)
    userPercentages.forEach((entry) => {
        const baseCount = Math.floor((entry.percentage / 100) * totalProspects);
        distribution.push({ ...entry, count: baseCount, isRemainder: false });
        allocated += baseCount;
    });

    // Step 2: Distribute remainder to balance load
    let remainder = totalProspects - allocated;

    if (remainder > 0) {
        // Sort by current count (ascending) to give remainder to those with least
        const sorted = [...distribution].sort((a, b) => a.count - b.count);

        for (let i = 0; i < remainder; i++) {
            const index = i % sorted.length;
            const item = distribution.find(d => d.key === sorted[index].key);
            if (item) {
                item.count++;
                item.isRemainder = true;
            }
        }
    }

    return distribution;
}

/**
 * Simulate distribution
 */
async function simulateDistribution() {
    try {
        const inputs = document.querySelectorAll('.percentage-input input');
        const total = Array.from(inputs).reduce((sum, input) => sum + parseFloat(input.value || 0), 0);

        if (total !== 100) {
            toastManager.warning('Distribution must total 100%');
            return;
        }

        // Get prospect count
        const prospectCountMatch = document.getElementById('filterPreview').textContent.match(/(\d+) prospects/);
        const prospectCount = prospectCountMatch ? parseInt(prospectCountMatch[1]) : allProspects.length;

        // Collect percentages from whichever distribution panel is active
        // (User-Based uses data-user-id; Territory-Based uses data-territory-id).
        const territories = await db.getAll('territories');
        const userPercentages = [];
        inputs.forEach(input => {
            const percentage = parseFloat(input.value) || 0;
            if (percentage <= 0) return;

            if (input.dataset.userId) {
                const user = allUsers.find(u => u.id == parseInt(input.dataset.userId));
                userPercentages.push({
                    key: 'u' + input.dataset.userId,
                    label: user ? user.name : `User ${input.dataset.userId}`,
                    sublabel: user ? `${user.role || ''}${user.region ? ' • ' + user.region : ''}` : '',
                    percentage
                });
            } else if (input.dataset.territoryId) {
                const terr = territories.find(t => t.id == parseInt(input.dataset.territoryId));
                userPercentages.push({
                    key: 't' + input.dataset.territoryId,
                    label: terr ? terr.name : `Territory ${input.dataset.territoryId}`,
                    sublabel: terr ? `${terr.type || 'Territory'}${terr.code ? ' • ' + terr.code : ''}` : 'Territory',
                    percentage
                });
            }
        });

        if (userPercentages.length === 0) {
            toastManager.warning('Please assign a percentage to at least one recruiter or territory');
            return;
        }

        // Calculate smart distribution
        const distribution = calculateSmartDistribution(prospectCount, userPercentages);

        // Verify all prospects are distributed
        const totalDistributed = distribution.reduce((sum, d) => sum + d.count, 0);

        const simulation = document.getElementById('distributionSimulation');
        simulation.innerHTML = `
            <h4 style="margin-bottom: 12px;">📊 Smart Distribution Preview</h4>
            <div style="background: white; padding: 16px; border-radius: 8px; border: 2px solid var(--success);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 2px solid var(--gray-200);">
                    <strong style="font-size: 16px;">Total Prospects: ${prospectCount}</strong>
                    <span style="background: #d1fae5; color: #065f46; padding: 6px 12px; border-radius: 6px; font-weight: 600; font-size: 14px;">
                        ✅ ${totalDistributed} Distributed (100%)
                    </span>
                </div>
                <div style="margin-top: 12px;">
                    ${distribution.map(d => {
                        const baseCount = Math.floor((d.percentage / 100) * prospectCount);
                        const remainder = d.count - baseCount;
                        return `
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px; background: var(--gray-50); border-radius: 6px; margin-bottom: 8px;">
                                <div style="display: flex; align-items: center; gap: 12px;">
                                    <div style="width: 36px; height: 36px; border-radius: 50%; background: var(--primary); color: white; display: flex; align-items: center; justify-content: center; font-weight: 700;">
                                        ${(d.label || '?').charAt(0)}
                                    </div>
                                    <div>
                                        <strong>${d.label || 'Unknown'}</strong>
                                        <div style="font-size: 11px; color: var(--gray-500);">${d.sublabel || ''}</div>
                                    </div>
                                </div>
                                <div style="text-align: right;">
                                    <strong style="font-size: 20px; color: var(--primary);">${d.count}</strong>
                                    <span style="color: var(--gray-600);"> leads</span>
                                    <div style="font-size: 11px; color: var(--gray-500);">
                                        ${d.percentage}% allocated${remainder > 0 ? ` + ${remainder} balanced` : ''}
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div style="margin-top: 16px; padding: 12px; background: var(--primary-light); border-radius: 6px; font-size: 13px;">
                    <strong>🎯 Load Balancing Applied:</strong> All ${prospectCount} prospects will be distributed.
                    ${prospectCount - distribution.reduce((sum, d) => sum + Math.floor((d.percentage / 100) * prospectCount), 0) > 0
                        ? `Remainder of ${prospectCount - distribution.reduce((sum, d) => sum + Math.floor((d.percentage / 100) * prospectCount), 0)} prospects distributed to balance workload.`
                        : 'Perfect distribution with no remainder.'}
                </div>
            </div>
        `;

        toastManager.success(`All ${prospectCount} prospects will be distributed!`, 'Smart Distribution');
    } catch (error) {
        console.error('Simulation error:', error);
        toastManager.error('Failed to simulate distribution');
    }
}

/**
 * Render campaign review
 */
function renderCampaignReview() {
    const name = document.getElementById('builderName').value;
    const channel = document.getElementById('builderChannel').value;
    const status = document.getElementById('builderStatus').value;
    const position = document.getElementById('builderPosition').value;
    const cadence = document.getElementById('builderCadence').value;

    const filterCount = document.querySelectorAll('.filter-row').length;
    const filterLogic = document.getElementById('builderFilterLogic').value;

    const inputs = document.querySelectorAll('.percentage-input input');
    const distributionCount = Array.from(inputs).filter(i => parseFloat(i.value) > 0).length;

    const review = document.getElementById('campaignReview');
    review.innerHTML = `
        <div class="review-section-item">
            <h4>Campaign Details</h4>
            <div class="review-row">
                <span class="review-label">Name:</span>
                <span class="review-value">${name || '(Not set)'}</span>
            </div>
            <div class="review-row">
                <span class="review-label">Channel:</span>
                <span class="review-value">${channel || '(Not set)'}</span>
            </div>
            <div class="review-row">
                <span class="review-label">Status:</span>
                <span class="review-value">${status}</span>
            </div>
            ${position ? `
            <div class="review-row">
                <span class="review-label">Position:</span>
                <span class="review-value">${position}</span>
            </div>` : ''}
            ${cadence ? `
            <div class="review-row">
                <span class="review-label">Cadence:</span>
                <span class="review-value">${cadence}</span>
            </div>` : ''}
        </div>

        <div class="review-section-item">
            <h4>Filters</h4>
            <div class="review-row">
                <span class="review-label">Filter Count:</span>
                <span class="review-value">${filterCount} filters</span>
            </div>
            ${filterLogic ? `
            <div class="review-row">
                <span class="review-label">Logic:</span>
                <span class="review-value">${filterLogic}</span>
            </div>` : ''}
        </div>

        <div class="review-section-item">
            <h4>Distribution</h4>
            <div class="review-row">
                <span class="review-label">Distribution Method:</span>
                <span class="review-value">User-Based</span>
            </div>
            <div class="review-row">
                <span class="review-label">Team Members:</span>
                <span class="review-value">${distributionCount} users assigned</span>
            </div>
        </div>
    `;
}

/**
 * Save campaign from builder
 */
async function saveCampaignFromBuilder(distributeNow = false) {
    try {
        // Validate
        const name = document.getElementById('builderName').value;
        const channel = document.getElementById('builderChannel').value;

        if (!name || !channel) {
            toastManager.warning('Please fill in campaign name and channel');
            updateBuilderStep(1);
            return;
        }

        // Check distribution
        const inputs = document.querySelectorAll('.percentage-input input');
        const total = Array.from(inputs).reduce((sum, input) => sum + parseFloat(input.value || 0), 0);

        // If distributing now, distribution must be 100%
        if (distributeNow && total !== 100) {
            toastManager.error(`To distribute now, distribution must total exactly 100%. Current: ${total}%`, 'Invalid Distribution');
            updateBuilderStep(3);
            return;
        }

        // If not distributing, allow 0% or 100%
        if (!distributeNow && total > 0 && total !== 100) {
            toastManager.error(`Distribution must total exactly 100%. Current total: ${total}%`, 'Invalid Distribution');
            updateBuilderStep(3);
            return;
        }

        // Collect filters
        const filters = {};
        document.querySelectorAll('.filter-row').forEach((row, index) => {
            const field = row.querySelector('.filter-field').value;
            const operator = row.querySelector('.filter-operator').value;
            const value = row.querySelector('.filter-value').value;

            if (field && operator && value) {
                const filterKey = campaignManager.getFilterKey(index + 1);
                filters[filterKey] = { field, operator, value };
            }
        });

        // Collect user distribution
        const userDistribution = [];
        inputs.forEach(input => {
            const userId = parseInt(input.dataset.userId);
            const percentage = parseFloat(input.value) || 0;
            if (percentage > 0) {
                userDistribution.push({ userId, percentage });
            }
        });

        // If distributing now, force status to Active
        const campaignData = {
            name: name,
            recordType: channel,
            status: distributeNow ? 'Active' : document.getElementById('builderStatus').value,
            position: document.getElementById('builderPosition').value,
            cadence: document.getElementById('builderCadence').value,
            filterLogic: document.getElementById('builderFilterLogic').value,
            parentId: document.getElementById('builderParent').value ? parseInt(document.getElementById('builderParent').value) : null,
            distributionType: 'User',
            userDistribution: userDistribution,
            ...filters
        };

        const editId = document.getElementById('editCampaignId').value;
        let savedCampaignId;

        if (editId) {
            await campaignManager.updateCampaign(parseInt(editId), campaignData);
            savedCampaignId = parseInt(editId);
            // Reconcile hierarchy when a parent was chosen/changed.
            if (campaignData.parentId) {
                await campaignManager.reparentCampaign(savedCampaignId, campaignData.parentId);
            }
            toastManager.success('Campaign updated successfully!');
        } else {
            const newCampaign = await campaignManager.createCampaign(campaignData);
            savedCampaignId = newCampaign.id;
            toastManager.success('Campaign created successfully!');
        }

        await loadAllData();

        // If distribute now, run distribution
        if (distributeNow) {
            try {
                toastManager.info('Adding members and distributing...', 'Please Wait');
                // New model: source eligible persons into the member pool first (§7),
                // then distribute the pool (§8).
                await campaignManager.addMembersByFilter(savedCampaignId);
                const result = await campaignManager.distributeCampaign(savedCampaignId, userDistribution);
                await loadAllData();

                toastManager.success(
                    `Campaign distributed! ${result.distributed} leads created from ${result.total} pooled members.`,
                    'Distribution Complete'
                );

                // Show campaign detail
                closeCampaignBuilder();
                await viewCampaignDetail(savedCampaignId);
            } catch (distError) {
                console.error('Distribution error:', distError);
                toastManager.error('Campaign saved but distribution failed: ' + distError.message, 'Distribution Error');
                closeCampaignBuilder();
                showView('campaigns', true);
            }
        } else {
            closeCampaignBuilder();
            showView('campaigns', true);
        }

    } catch (error) {
        console.error('Save error:', error);
        toastManager.error('Failed to save campaign: ' + error.message);
    }
}

/**
 * View campaign detail
 */
async function viewCampaignDetail(id) {
    try {
        currentCampaignId = id;
        const campaign = await campaignManager.getCampaign(id);
        const members = await campaignManager.getCampaignMembers(id);
        const campaignLeads = allLeads.filter(l => l.campaignId === id);

        // Update header
        document.getElementById('detailCampaignName').textContent = campaign.name;
        document.getElementById('detailCampaignSubtitle').textContent = `${campaign.recordType} Campaign • Created ${new Date(campaign.createdDate).toLocaleDateString()}`;

        // Update metrics
        document.getElementById('detailMemberCount').textContent = members.length;
        document.getElementById('detailLeadCount').textContent = campaignLeads.length;
        document.getElementById('detailStatus').textContent = campaign.status;
        document.getElementById('detailChannel').textContent = campaign.recordType;

        // Update icons
        const statusIcons = { 'Draft': '📝', 'Active': '✅', 'Closed': '🔒' };
        const channelIcons = { 'AR': '🎯', 'ISAR': '🏢', 'DISAR': '💼', 'IS': '🏛️' };
        document.getElementById('detailStatusIcon').textContent = statusIcons[campaign.status] || '📝';
        document.getElementById('detailChannelIcon').textContent = channelIcons[campaign.recordType] || '🎯';

        // Distribute Pool button is always available in the workflow card.
        const distBtn = document.getElementById('detailDistributeBtn');
        if (distBtn) distBtn.style.display = 'inline-flex';

        // Show redistribute button only if there are leads to redistribute
        document.getElementById('detailRedistributeBtn').style.display =
            campaignLeads.length > 0 ? 'block' : 'none';

        // Show close campaign button only for non-closed campaigns (Blueprint §13)
        const closeCampaignBtn = document.getElementById('detailCloseCampaignBtn');
        if (closeCampaignBtn) {
            closeCampaignBtn.style.display = campaign.status !== 'Closed' ? 'block' : 'none';
        }

        // Render campaign info
        const filterCount = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18]
            .filter(i => campaign[campaignManager.getFilterKey(i)])
            .length;

        document.getElementById('detailCampaignInfo').innerHTML = `
            <div class="review-section-item">
                <h4>Basic Information</h4>
                <div class="review-row">
                    <span class="review-label">Campaign Name:</span>
                    <span class="review-value">${campaign.name}</span>
                </div>
                <div class="review-row">
                    <span class="review-label">Channel:</span>
                    <span class="review-value"><span class="badge badge-${campaign.recordType.toLowerCase()}">${campaign.recordType}</span></span>
                </div>
                <div class="review-row">
                    <span class="review-label">Status:</span>
                    <span class="review-value"><span class="badge badge-${campaign.status.toLowerCase()}">${campaign.status}</span></span>
                </div>
                ${campaign.position ? `
                <div class="review-row">
                    <span class="review-label">Position:</span>
                    <span class="review-value">${campaign.position}</span>
                </div>` : ''}
                ${campaign.cadence ? `
                <div class="review-row">
                    <span class="review-label">Cadence:</span>
                    <span class="review-value">${campaign.cadence}</span>
                </div>` : ''}
                <div class="review-row">
                    <span class="review-label">Created Date:</span>
                    <span class="review-value">${new Date(campaign.createdDate).toLocaleString()}</span>
                </div>
            </div>
            ${filterCount > 0 ? `
            <div class="review-section-item">
                <h4>Filters & Targeting</h4>
                <div class="review-row">
                    <span class="review-label">Active Filters:</span>
                    <span class="review-value">${filterCount} filters configured</span>
                </div>
                ${campaign.filterLogic ? `
                <div class="review-row">
                    <span class="review-label">Filter Logic:</span>
                    <span class="review-value">${campaign.filterLogic}</span>
                </div>` : ''}
            </div>` : ''}
        `;

        // Render the member pool (hierarchy-wide Sent members) + distribution grid.
        await renderMemberPool(campaign);
        renderDetailDistributionGrid(campaign);

        // Distribution is restricted to L2/L3. L1 shows a note instead.
        const isL1 = (campaign.level || 1) === 1;
        const distSection = document.getElementById('distributeSection');
        const l1Note = document.getElementById('l1DistributeNote');
        if (distSection) distSection.style.display = isL1 ? 'none' : 'block';
        if (l1Note) l1Note.style.display = isL1 ? 'block' : 'none';

        // Render leads table with selection checkboxes
        if (campaignLeads.length > 0) {
            // Filter to redistributable leads (Assigned - Not Working, Assigned - Working)
            const redistributableLeads = campaignLeads.filter(l =>
                l.leadStatus === 'Assigned - Not Working' || l.leadStatus === 'Assigned - Working'
            );

            document.getElementById('detailLeadsTable').innerHTML = `
                <div style="margin-bottom: 12px; padding: 12px; background: var(--gray-50); border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" id="selectAllLeads" onchange="toggleAllLeads()" style="width: 18px; height: 18px; cursor: pointer;">
                            <strong>Select All Redistributable Leads</strong>
                        </label>
                        <small style="color: var(--gray-600); margin-left: 26px;">
                            ${redistributableLeads.length} of ${campaignLeads.length} leads eligible for redistribution
                        </small>
                    </div>
                    <div id="selectedLeadsCountTop" style="font-weight: 600; color: var(--primary);"></div>
                </div>
                <table class="data-table">
                    <thead>
                        <tr>
                            <th style="width: 40px;">Select</th>
                            <th>Lead ID</th>
                            <th>Related Account</th>
                            <th>Status</th>
                            <th>Owner</th>
                            <th>Created</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${campaignLeads.map(l => {
                            const isRedistributable = l.leadStatus === 'Assigned - Not Working' || l.leadStatus === 'Assigned - Working';
                            const ownerUser = allUsers.find(u => u.id === l.ownerId);
                            const relatedProspect = allProspects.find(p => p.id === l.relatedAccountId);
                            const prospectName = relatedProspect ? `${relatedProspect.firstName} ${relatedProspect.lastName}` : `Account ${l.relatedAccountId}`;
                            return `
                            <tr class="${!isRedistributable ? 'lead-not-redistributable' : ''}" style="${!isRedistributable ? 'opacity: 0.5;' : ''}">
                                <td>
                                    ${isRedistributable ? `
                                        <input type="checkbox" class="lead-checkbox" data-lead-id="${l.id}"
                                               onchange="updateSelectedLeadsCount()" style="width: 18px; height: 18px; cursor: pointer;">
                                    ` : `
                                        <span style="color: var(--gray-400);" title="Lead status not eligible for redistribution">-</span>
                                    `}
                                </td>
                                <td><strong>${l.id}</strong></td>
                                <td><strong>${prospectName}</strong>${relatedProspect ? `<br><small style="color: var(--gray-500);">${relatedProspect.firmName}</small>` : ''}</td>
                                <td><span class="badge">${l.leadStatus}</span></td>
                                <td>${ownerUser ? ownerUser.name : 'Unassigned'}</td>
                                <td>${new Date(l.createdDate).toLocaleString()}</td>
                            </tr>
                        `}).join('')}
                    </tbody>
                </table>
                ${redistributableLeads.length === 0 ? `
                    <div style="margin-top: 16px; padding: 12px; background: var(--warning); color: var(--gray-700); border-radius: 8px;">
                        <strong>⚠️ No leads eligible for redistribution</strong><br>
                        <small>Only leads with status "Assigned - Not Working" or "Assigned - Working" can be redistributed.</small>
                    </div>
                ` : ''}
            `;
            updateSelectedLeadsCount();
        } else {
            document.getElementById('detailLeadsTable').innerHTML = `
                <div style="text-align: center; padding: 60px; color: var(--gray-500);">
                    <div style="font-size: 48px; margin-bottom: 16px;">📋</div>
                    <strong>No leads created yet</strong>
                    <p style="margin-top: 8px;">Leads will appear here after campaign distribution</p>
                </div>
            `;
        }

        // Render hierarchy tree
        await renderCampaignHierarchy(campaign);

        // Show "Create Child Campaign" button for L1/L2 campaigns only (max 3 levels)
        const campaignLevel = getCampaignLevel(campaign);
        const createChildBtn = document.getElementById('createChildCampaignBtn');
        if (createChildBtn) {
            createChildBtn.style.display = campaignLevel < 3 ? 'inline-flex' : 'none';
        }

        // Show detail view
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.getElementById('campaignDetailView').classList.add('active');

    } catch (error) {
        console.error('Error loading campaign detail:', error);
        toastManager.error('Failed to load campaign details');
    }
}

/**
 * Render the campaign hierarchy tree (Blueprint §5.1, §9 getCampaignHierarchy).
 */
async function renderCampaignHierarchy(campaign) {
    const el = document.getElementById('campaignHierarchyTree');
    if (!el) return;

    const hierarchy = await campaignManager.getCampaignHierarchy(campaign.id);
    if (hierarchy.length <= 1) {
        el.innerHTML = '<p style="color: var(--gray-500);">This is a standalone campaign (no parent or children). Edit it and pick a Parent Campaign to build a hierarchy.</p>';
        return;
    }

    const rootId = campaign.baseCampaign || campaign.id;
    const byParent = {};
    hierarchy.forEach(c => {
        const key = c.parentId || 'root';
        (byParent[key] = byParent[key] || []).push(c);
    });

    const renderNode = (c, depth) => {
        const kids = byParent[c.id] || [];
        const isCurrent = c.id === campaign.id;
        const memberCount = c.campaignMemberCount || 0;
        let html = `
            <div style="padding: 8px 0 8px ${depth * 28}px; border-bottom: 1px solid var(--gray-100); display: flex; align-items: center; gap: 10px;">
                <span class="badge badge-draft">L${c.level || 1}</span>
                <a href="#" onclick="viewCampaignDetail(${c.id}); return false;" style="${isCurrent ? 'font-weight:700;color:var(--primary);' : ''}">${c.name}</a>
                <span class="badge badge-${c.recordType.toLowerCase()}">${c.recordType}</span>
                <span style="font-size:12px;color:var(--gray-500);">${memberCount} members${isCurrent ? ' • (this campaign)' : ''}</span>
            </div>`;
        kids.sort((a, b) => a.id - b.id).forEach(k => { html += renderNode(k, depth + 1); });
        return html;
    };

    const roots = (byParent['root'] || hierarchy.filter(c => c.id === rootId));
    el.innerHTML = roots.map(r => renderNode(r, 0)).join('') ||
        '<p style="color: var(--gray-500);">Hierarchy unavailable.</p>';
}

/**
 * Render the member pool (hierarchy-wide Sent members) on the campaign detail.
 */
async function renderMemberPool(campaign) {
    const el = document.getElementById('memberPoolTable');
    const badge = document.getElementById('poolCountBadge');
    if (!el) return;

    const pool = await campaignManager.getHierarchyMemberPool(campaign.id, 'Sent');
    if (badge) badge.textContent = `${pool.length} available`;

    if (pool.length === 0) {
        el.innerHTML = `<div style="text-align:center;padding:40px;color:var(--gray-500);">
            <div style="font-size:40px;margin-bottom:12px;">📭</div>
            <strong>No members in the pool</strong>
            <p style="margin-top:6px;">Click "Add Eligible Members" to source prospects into this campaign.</p>
        </div>`;
        return;
    }

    const isDISAR = campaign.recordType === 'DISAR';
    el.innerHTML = `
        <table class="data-table">
            <thead><tr><th>Prospect</th><th>Source Campaign</th><th>Status</th>${isDISAR ? '<th>Review</th>' : ''}</tr></thead>
            <tbody>
                ${pool.map(m => {
                    const p = allProspects.find(x => x.id === m.personAccountId);
                    const src = allCampaigns.find(c => c.id === m.campaignId);
                    const srcLabel = src ? `${src.name} <span class="badge badge-draft">L${src.level || 1}</span>` : `Campaign ${m.campaignId}`;
                    const fromAncestor = m.campaignId !== campaign.id;
                    return `<tr>
                        <td><strong>${p ? p.firstName + ' ' + p.lastName : 'Person ' + m.personAccountId}</strong>${p ? `<br><small style="color:var(--gray-500);">${p.firmName}</small>` : ''}</td>
                        <td>${srcLabel}${fromAncestor ? ' <span class="badge badge-is">from hierarchy</span>' : ''}</td>
                        <td><span class="badge badge-active">${m.status}</span></td>
                        ${isDISAR ? `<td><span class="badge ${m.reviewStatus === 'Accept' ? 'badge-active' : 'badge-closed'}">${m.reviewStatus || 'Pending'}</span></td>` : ''}
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

/**
 * Render the inline recruiter %-grid on the campaign detail distribute step.
 */
function renderDetailDistributionGrid(campaign) {
    const el = document.getElementById('detailDistributionGrid');
    if (!el) return;
    const saved = {};
    (campaign.userDistribution || []).forEach(u => { saved[u.userId] = u.percentage; });

    el.innerHTML = allUsers.map(u => `
        <div class="distribution-row">
            <div class="user-info">
                <div class="user-avatar">${u.name.charAt(0)}</div>
                <div class="user-details"><strong>${u.name}</strong><small>${u.role || ''}${u.region ? ' • ' + u.region : ''}</small></div>
            </div>
            <div class="percentage-input">
                <input type="number" min="0" max="100" step="1" value="${saved[u.id] || 0}" data-user-id="${u.id}"
                       oninput="updateDetailDistributionTotal()"> %
            </div>
        </div>`).join('');
    updateDetailDistributionTotal();
}

function updateDetailDistributionTotal() {
    const inputs = document.querySelectorAll('#detailDistributionGrid .percentage-input input');
    const total = Array.from(inputs).reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    const el = document.getElementById('detailDistributionTotal');
    if (el) { el.textContent = total + '%'; el.style.color = total === 100 ? '#065f46' : 'var(--gray-700)'; }
}

/**
 * Add eligible members to this campaign's pool (standalone Add, Blueprint §7).
 */
async function addMembersFromDetail() {
    try {
        toastManager.info('Sourcing eligible members...', 'Please Wait');
        const res = await campaignManager.addMembersByFilter(currentCampaignId);
        await loadAllData();
        toastManager.success(
            `Added ${res.added} member(s) to the pool` + (res.skipped ? `, ${res.skipped} already members` : ''),
            'Members Added'
        );
        const campaign = await campaignManager.getCampaign(currentCampaignId);
        await renderMemberPool(campaign);
    } catch (e) {
        toastManager.error('Failed to add members: ' + e.message);
    }
}

// ============================================================
// ADD MEMBERS MODAL (Blueprint §7 - Member Sourcing)
// Allows filtering and selecting which prospects to add
// ============================================================

let previewedProspects = [];
let selectedProspectIds = new Set();

/**
 * Show the Add Members modal
 */
async function showAddMembersModal() {
    if (!currentCampaignId) {
        toastManager.error('No campaign selected');
        return;
    }

    const campaign = await campaignManager.getCampaign(currentCampaignId);
    document.getElementById('addMembersCampaignName').textContent = `Adding to: ${campaign.name}`;

    // Reset form
    document.getElementById('addMembersAumMin').value = '';
    document.getElementById('addMembersAumMax').value = '';
    document.getElementById('addMembersGdcMin').value = '';
    document.getElementById('addMembersGdcMax').value = '';
    document.getElementById('addMembersState').value = '';
    document.getElementById('addMembersFirm').value = '';

    // Reset preview
    previewedProspects = [];
    selectedProspectIds.clear();
    document.getElementById('addMembersPreviewSection').style.display = 'none';
    document.getElementById('prospectsPreviewTable').innerHTML = '';
    document.getElementById('addSelectedMembersBtn').disabled = true;

    document.getElementById('addMembersModal').style.display = 'flex';
}

/**
 * Close the Add Members modal
 */
function closeAddMembersModal() {
    document.getElementById('addMembersModal').style.display = 'none';
}

/**
 * Preview eligible members based on filters
 */
async function previewEligibleMembers() {
    try {
        toastManager.info('Finding eligible prospects...');

        // Get eligible prospects from campaign manager
        const eligible = await campaignManager.sourceMembersForCampaign(currentCampaignId);

        // Apply additional UI filters
        const aumMin = parseFloat(document.getElementById('addMembersAumMin').value) || 0;
        const aumMax = parseFloat(document.getElementById('addMembersAumMax').value) || Infinity;
        const gdcMin = parseFloat(document.getElementById('addMembersGdcMin').value) || 0;
        const gdcMax = parseFloat(document.getElementById('addMembersGdcMax').value) || Infinity;
        const state = document.getElementById('addMembersState').value;
        const firm = document.getElementById('addMembersFirm').value.toLowerCase();

        previewedProspects = eligible.filter(p => {
            if (p.aum < aumMin || p.aum > aumMax) return false;
            if (p.gdc < gdcMin || p.gdc > gdcMax) return false;
            if (state && p.state !== state) return false;
            if (firm && !((p.firmName || '').toLowerCase().includes(firm))) return false;
            return true;
        });

        // Check which are already members
        const existingMembers = await campaignManager.db.getByIndex('campaignMembers', 'campaignId', currentCampaignId);
        const existingPersonIds = new Set(existingMembers.map(m => m.personId));

        // Filter out already-members
        previewedProspects = previewedProspects.filter(p => !existingPersonIds.has(p.id));

        // Reset selection
        selectedProspectIds.clear();

        // Show preview section
        document.getElementById('addMembersPreviewSection').style.display = 'block';
        document.getElementById('previewCount').textContent = `${previewedProspects.length} found`;
        document.getElementById('selectAllProspects').checked = false;
        updateSelectedCount();

        // Render table
        renderProspectsPreviewTable();

        if (previewedProspects.length === 0) {
            toastManager.info('No new eligible prospects found with these filters');
        } else {
            toastManager.success(`Found ${previewedProspects.length} eligible prospects`);
        }

    } catch (error) {
        console.error('Preview error:', error);
        toastManager.error('Failed to preview prospects: ' + error.message);
    }
}

/**
 * Render the prospects preview table - simplified for compact modal
 */
function renderProspectsPreviewTable() {
    const container = document.getElementById('prospectsPreviewTable');

    if (previewedProspects.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 24px; color: var(--gray-500);">
                <div style="font-size: 32px; margin-bottom: 8px;">📭</div>
                <p>No new prospects found matching your criteria</p>
            </div>
        `;
        return;
    }

    // Simplified compact table with just name, firm, AUM
    container.innerHTML = `
        <table class="data-table" style="width: 100%; table-layout: fixed;">
            <thead>
                <tr>
                    <th style="width: 30px;"></th>
                    <th style="width: 40%;">Name</th>
                    <th style="width: 35%;">Firm</th>
                    <th style="width: 25%; text-align: right;">AUM</th>
                </tr>
            </thead>
            <tbody>
                ${previewedProspects.map(p => `
                    <tr class="prospect-row ${selectedProspectIds.has(p.id) ? 'selected' : ''}" data-id="${p.id}" onclick="toggleProspectSelection(${p.id})">
                        <td>
                            <input type="checkbox" class="prospect-checkbox" data-id="${p.id}"
                                ${selectedProspectIds.has(p.id) ? 'checked' : ''}
                                onclick="event.stopPropagation();"
                                onchange="toggleProspectSelection(${p.id})">
                        </td>
                        <td style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><strong>${p.firstName} ${p.lastName}</strong></td>
                        <td style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${p.firmName || '-'}</td>
                        <td style="text-align: right;">$${((p.aum || 0) / 1000000).toFixed(1)}M</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Toggle selection of a single prospect
 */
function toggleProspectSelection(id) {
    // Ensure id is a number for consistent comparison
    const numId = typeof id === 'string' ? parseInt(id) : id;

    if (selectedProspectIds.has(numId)) {
        selectedProspectIds.delete(numId);
    } else {
        selectedProspectIds.add(numId);
    }
    updateSelectedCount();
    updateRowHighlights();
}

/**
 * Toggle select all prospects
 */
function toggleSelectAllProspects() {
    const selectAll = document.getElementById('selectAllProspects').checked;
    if (selectAll) {
        previewedProspects.forEach(p => selectedProspectIds.add(p.id));
    } else {
        selectedProspectIds.clear();
    }
    updateSelectedCount();
    renderProspectsPreviewTable();
}

/**
 * Update selected count display
 */
function updateSelectedCount() {
    document.getElementById('selectedCount').textContent = `${selectedProspectIds.size} selected`;
    document.getElementById('addSelectedMembersBtn').disabled = selectedProspectIds.size === 0;
}

/**
 * Update row highlights
 */
function updateRowHighlights() {
    document.querySelectorAll('.prospect-row').forEach(row => {
        const id = parseInt(row.dataset.id);
        const checkbox = row.querySelector('.prospect-checkbox');
        if (selectedProspectIds.has(id)) {
            row.classList.add('selected');
            if (checkbox) checkbox.checked = true;
        } else {
            row.classList.remove('selected');
            if (checkbox) checkbox.checked = false;
        }
    });
}

/**
 * Add selected members to the campaign
 */
async function addSelectedMembers() {
    if (selectedProspectIds.size === 0) {
        toastManager.warning('Please select at least one prospect');
        return;
    }

    try {
        toastManager.info(`Adding ${selectedProspectIds.size} members...`);

        const result = await campaignManager.addMembers(currentCampaignId, Array.from(selectedProspectIds));

        await loadAllData();
        closeAddMembersModal();

        toastManager.success(
            `Added ${result.added} member(s) to the pool` + (result.skipped ? `, ${result.skipped} already members` : ''),
            'Members Added'
        );

        // Refresh the campaign detail view
        const campaign = await campaignManager.getCampaign(currentCampaignId);
        await renderMemberPool(campaign);

    } catch (error) {
        console.error('Add members error:', error);
        toastManager.error('Failed to add members: ' + error.message);
    }
}

/**
 * Distribute the member pool using the inline recruiter grid.
 */
async function distributePoolFromDetail() {
    const inputs = document.querySelectorAll('#detailDistributionGrid .percentage-input input');
    const ud = [];
    inputs.forEach(i => { const pct = parseFloat(i.value) || 0; if (pct > 0) ud.push({ userId: parseInt(i.dataset.userId), percentage: pct }); });

    const total = ud.reduce((s, u) => s + u.percentage, 0);
    if (total !== 100) { toastManager.warning(`Distribution must total exactly 100%. Current: ${total}%`); return; }

    try {
        toastManager.info('Distributing pool...', 'Please Wait');
        const res = await campaignManager.distributeCampaign(currentCampaignId, ud);
        await loadAllData();
        if (res.distributed === 0) {
            toastManager.warning(res.message || 'No members were distributed');
        } else {
            toastManager.success(`Distributed ${res.distributed} of ${res.total} pooled members into leads`, 'Distribution Complete');
        }
        viewCampaignDetail(currentCampaignId);
    } catch (e) {
        toastManager.error('Failed to distribute: ' + e.message);
    }
}

/**
 * Back to campaign list
 */
function backToCampaignList() {
    showView('campaigns', true);
}

/**
 * Edit campaign from detail view
 */
function editCampaignFromDetail() {
    if (currentCampaignId) {
        editCampaignAction(currentCampaignId);
    }
}

/**
 * Distribute campaign from detail view
 */
async function distributeCampaignFromDetail() {
    if (!currentCampaignId) return;

    if (!confirm('Are you sure you want to distribute this campaign? This will create leads for all eligible persons.')) return;

    try {
        const result = await campaignManager.distributeCampaign(currentCampaignId);
        toastManager.success(`Campaign distributed! ${result.distributed} members distributed out of ${result.total} eligible.`, 'Distribution Complete');

        // Reload detail view
        await loadAllData();
        await viewCampaignDetail(currentCampaignId);
    } catch (error) {
        console.error('Distribution error:', error);
        toastManager.error('Failed to distribute campaign: ' + error.message);
    }
}

/**
 * Edit campaign action
 */
async function editCampaignAction(id) {
    try {
        const campaign = await campaignManager.getCampaign(id);

        // Load into builder
        currentCampaignId = id;
        showCampaignBuilder();

        document.getElementById('builderTitle').textContent = 'Edit Campaign';
        document.getElementById('editCampaignId').value = id;
        document.getElementById('builderName').value = campaign.name;
        document.getElementById('builderChannel').value = campaign.recordType;
        document.getElementById('builderStatus').value = campaign.status;
        document.getElementById('builderPosition').value = campaign.position || '';
        document.getElementById('builderCadence').value = campaign.cadence || '';
        document.getElementById('builderFilterLogic').value = campaign.filterLogic || '';

        // Parent campaign (exclude self to prevent cycles)
        populateParentCampaignOptions(id);
        document.getElementById('builderParent').value = campaign.parentId || '';
        onParentCampaignChange();

        // Load filters
        filterCounter = 0;
        document.getElementById('filterBuilder').innerHTML = '';
        for (let i = 1; i <= 18; i++) {
            const filterKey = campaignManager.getFilterKey(i);
            if (campaign[filterKey]) {
                filterCounter++;
                const container = document.getElementById('filterBuilder');
                const filterRow = document.createElement('div');
                filterRow.className = 'filter-row';
                filterRow.innerHTML = `
                    <div class="filter-number">${filterCounter}</div>
                    <select class="filter-field">
                        <option value="">Select Field</option>
                        <option value="aum" ${campaign[filterKey].field === 'aum' ? 'selected' : ''}>AUM</option>
                        <option value="gdc" ${campaign[filterKey].field === 'gdc' ? 'selected' : ''}>GDC</option>
                        <option value="zip" ${campaign[filterKey].field === 'zip' ? 'selected' : ''}>ZIP Code</option>
                        <option value="state" ${campaign[filterKey].field === 'state' ? 'selected' : ''}>State</option>
                        <option value="firmName" ${campaign[filterKey].field === 'firmName' ? 'selected' : ''}>Firm Name</option>
                        <option value="registrationType" ${campaign[filterKey].field === 'registrationType' ? 'selected' : ''}>Registration Type</option>
                    </select>
                    <select class="filter-operator">
                        <option value="equals" ${campaign[filterKey].operator === 'equals' ? 'selected' : ''}>Equals</option>
                        <option value="notEquals" ${campaign[filterKey].operator === 'notEquals' ? 'selected' : ''}>Not Equals</option>
                        <option value="contains" ${campaign[filterKey].operator === 'contains' ? 'selected' : ''}>Contains</option>
                        <option value="greaterThan" ${campaign[filterKey].operator === 'greaterThan' ? 'selected' : ''}>Greater Than</option>
                        <option value="lessThan" ${campaign[filterKey].operator === 'lessThan' ? 'selected' : ''}>Less Than</option>
                    </select>
                    <input type="text" class="filter-value" placeholder="Value" value="${campaign[filterKey].value}">
                    <button class="remove-filter-btn" onclick="this.parentElement.remove(); renumberFilters();">×</button>
                `;
                container.appendChild(filterRow);
            }
        }

        toastManager.info('Campaign loaded for editing');

    } catch (error) {
        console.error('Edit error:', error);
        toastManager.error('Failed to load campaign for editing');
    }
}

/**
 * Delete campaign action
 */
async function deleteCampaignAction(id) {
    if (!confirm('Are you sure you want to delete this campaign?')) return;

    try {
        await campaignManager.deleteCampaign(id);
        await loadAllData();
        renderCampaignTable();
        toastManager.success('Campaign deleted successfully');
    } catch (error) {
        console.error('Delete error:', error);
        toastManager.error('Failed to delete campaign');
    }
}

/**
 * Toggle all lead checkboxes
 */
function toggleAllLeads() {
    const selectAll = document.getElementById('selectAllLeads');
    const checkboxes = document.querySelectorAll('.lead-checkbox');
    checkboxes.forEach(cb => cb.checked = selectAll.checked);
    updateSelectedLeadsCount();
}

/**
 * Update selected leads count
 */
function updateSelectedLeadsCount() {
    const checkboxes = document.querySelectorAll('.lead-checkbox:checked');
    const count = checkboxes.length;

    const countDisplay = document.getElementById('selectedLeadsCountTop');
    if (countDisplay) {
        countDisplay.textContent = count > 0 ? `${count} selected` : '';
    }

    // Update redistribute button
    const redistributeBtn = document.querySelector('[onclick*="showRedistributeInterface"]');
    if (redistributeBtn) {
        if (count > 0) {
            redistributeBtn.textContent = `🔄 Redistribute ${count} Selected Lead${count !== 1 ? 's' : ''}`;
            redistributeBtn.disabled = false;
        } else {
            redistributeBtn.textContent = '🔄 Redistribute Leads';
            redistributeBtn.disabled = true;
        }
    }
}

/**
 * Show redistribute interface
 */
async function showRedistributeInterface() {
    if (!currentCampaignId) return;

    try {
        // Get selected leads only
        const selectedCheckboxes = document.querySelectorAll('.lead-checkbox:checked');
        if (selectedCheckboxes.length === 0) {
            toastManager.warning('Please select leads to redistribute');
            return;
        }

        const selectedLeadIds = Array.from(selectedCheckboxes).map(cb => parseInt(cb.dataset.leadId));
        const campaignLeads = allLeads.filter(l => selectedLeadIds.includes(l.id));

        const campaign = await campaignManager.getCampaign(currentCampaignId);

        // Calculate current distribution
        const currentDistribution = {};
        campaignLeads.forEach(lead => {
            if (lead.ownerId) {
                currentDistribution[lead.ownerId] = (currentDistribution[lead.ownerId] || 0) + 1;
            }
        });

        // Show current distribution
        const currentDistDiv = document.getElementById('currentDistribution');
        currentDistDiv.innerHTML = Object.keys(currentDistribution).map(userId => {
            const user = allUsers.find(u => u.id == userId);
            const count = currentDistribution[userId];
            const percentage = ((count / campaignLeads.length) * 100).toFixed(1);
            return `
                <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--gray-200);">
                    <span><strong>${user ? user.name : 'User ' + userId}</strong></span>
                    <span>${count} leads (${percentage}%)</span>
                </div>
            `;
        }).join('');

        // Show new distribution inputs
        const newDistDiv = document.getElementById('newDistribution');
        newDistDiv.innerHTML = allUsers.map(user => {
            const currentCount = currentDistribution[user.id] || 0;
            const currentPercentage = ((currentCount / campaignLeads.length) * 100).toFixed(1);
            return `
                <div class="distribution-row" style="margin-bottom: 8px;">
                    <div class="user-info">
                        <div class="user-avatar">${user.name.charAt(0)}</div>
                        <div class="user-details">
                            <strong>${user.name}</strong>
                            <small>Currently: ${currentCount} leads</small>
                        </div>
                    </div>
                    <div class="percentage-input">
                        <input type="number" min="0" max="100" step="0.1" value="${currentPercentage}"
                               data-user-id="${user.id}" class="redistribute-input"
                               oninput="this.value = Math.min(100, Math.max(0, parseFloat(this.value) || 0)); updateRedistributeTotal();"
                               onchange="updateRedistributeTotal()"> %
                    </div>
                </div>
            `;
        }).join('');

        updateRedistributeTotal();

        // Show the redistribute card
        document.getElementById('redistributeCard').style.display = 'block';
        document.getElementById('redistributeCard').scrollIntoView({ behavior: 'smooth' });

    } catch (error) {
        console.error('Error loading redistribute interface:', error);
        toastManager.error('Failed to load redistribution interface');
    }
}

/**
 * Hide redistribute interface
 */
function hideRedistributeInterface() {
    document.getElementById('redistributeCard').style.display = 'none';
    document.getElementById('redistributePreview').innerHTML = '';
}

/**
 * Update redistribute total
 */
function updateRedistributeTotal() {
    const inputs = document.querySelectorAll('.redistribute-input');
    let total = 0;

    inputs.forEach(input => {
        let value = parseFloat(input.value) || 0;
        if (value > 100) {
            input.value = 100;
            value = 100;
        }
        if (value < 0) {
            input.value = 0;
            value = 0;
        }
        total += value;
    });

    const totalElement = document.getElementById('redistributeTotal');
    const parentDiv = totalElement.parentElement;
    totalElement.textContent = `${total.toFixed(1)}%`;

    // Visual feedback
    if (total === 100) {
        totalElement.style.color = 'var(--success)';
        parentDiv.style.background = '#d1fae5';
        parentDiv.style.border = '2px solid var(--success)';
    } else if (total > 100) {
        totalElement.style.color = 'var(--danger)';
        parentDiv.style.background = '#fee2e2';
        parentDiv.style.border = '2px solid var(--danger)';
    } else if (total > 0) {
        totalElement.style.color = 'var(--warning)';
        parentDiv.style.background = '#fef3c7';
        parentDiv.style.border = '2px solid var(--warning)';
    } else {
        totalElement.style.color = 'var(--gray-600)';
        parentDiv.style.background = 'var(--gray-100)';
        parentDiv.style.border = '2px solid var(--gray-300)';
    }
}

/**
 * Simulate redistribution
 */
async function simulateRedistribution() {
    try {
        // Get selected leads
        const selectedCheckboxes = document.querySelectorAll('.lead-checkbox:checked');
        if (selectedCheckboxes.length === 0) {
            toastManager.warning('Please select leads to redistribute');
            return;
        }

        const selectedLeadIds = Array.from(selectedCheckboxes).map(cb => parseInt(cb.dataset.leadId));
        const selectedLeads = allLeads.filter(l => selectedLeadIds.includes(l.id));
        const totalLeads = selectedLeads.length;

        const inputs = document.querySelectorAll('.redistribute-input');
        const total = Array.from(inputs).reduce((sum, input) => sum + parseFloat(input.value || 0), 0);

        if (Math.abs(total - 100) > 0.1) {
            toastManager.warning('Distribution must total exactly 100%');
            return;
        }

        // Collect new percentages
        const newPercentages = [];
        inputs.forEach(input => {
            const userId = parseInt(input.dataset.userId);
            const user = allUsers.find(u => u.id === userId);
            const percentage = parseFloat(input.value) || 0;
            if (percentage > 0) {
                newPercentages.push({ userId, user, percentage });
            }
        });

        // Use Blueprint quota algorithm
        const quotas = campaignManager.calculateQuotasBlueprint(totalLeads, newPercentages);

        // Build distribution array for display
        const distribution = newPercentages.map(p => ({
            userId: p.userId,
            user: p.user,
            count: quotas[p.userId]
        }));

        // Calculate changes
        const currentDistribution = {};
        selectedLeads.forEach(lead => {
            if (lead.ownerId) {
                currentDistribution[lead.ownerId] = (currentDistribution[lead.ownerId] || 0) + 1;
            }
        });

        // Show preview
        const preview = document.getElementById('redistributePreview');
        preview.innerHTML = `
            <div style="background: white; padding: 20px; border-radius: 12px; border: 2px solid var(--primary);">
                <h4 style="margin-bottom: 16px; color: var(--primary);">📊 Redistribution Preview</h4>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 16px; padding: 12px; background: var(--gray-50); border-radius: 8px;">
                    <div style="text-align: center;">
                        <div style="font-size: 24px; font-weight: 700; color: var(--gray-700);">${totalLeads}</div>
                        <div style="font-size: 12px; color: var(--gray-600);">Total Leads</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="font-size: 24px; font-weight: 700; color: var(--warning);">${Object.keys(currentDistribution).length}</div>
                        <div style="font-size: 12px; color: var(--gray-600);">Current Users</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="font-size: 24px; font-weight: 700; color: var(--success);">${distribution.length}</div>
                        <div style="font-size: 12px; color: var(--gray-600);">New Users</div>
                    </div>
                </div>
                <table class="data-table" style="margin-top: 16px;">
                    <thead>
                        <tr>
                            <th>User</th>
                            <th>Current</th>
                            <th>New</th>
                            <th>Change</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${distribution.map(d => {
                            const current = currentDistribution[d.userId] || 0;
                            const change = d.count - current;
                            const changeColor = change > 0 ? 'var(--success)' : change < 0 ? 'var(--danger)' : 'var(--gray-500)';
                            const changeSymbol = change > 0 ? '+' : '';
                            return `
                                <tr>
                                    <td><strong>${d.user.name}</strong></td>
                                    <td>${current} leads</td>
                                    <td><strong>${d.count} leads</strong></td>
                                    <td style="color: ${changeColor}; font-weight: 600;">
                                        ${changeSymbol}${change} ${change !== 0 ? (change > 0 ? '↑' : '↓') : ''}
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
                <div style="margin-top: 16px; padding: 12px; background: var(--primary-light); border-radius: 8px; font-size: 13px;">
                    <strong>🎯 Ready to redistribute:</strong> ${totalLeads} leads will be reassigned according to the new percentages.
                </div>
            </div>
        `;

        toastManager.success('Preview generated!', 'Redistribution Preview');
    } catch (error) {
        console.error('Simulation error:', error);
        toastManager.error('Failed to simulate redistribution');
    }
}

/**
 * Execute redistribution
 */
async function executeRedistribution() {
    if (!currentCampaignId) return;

    // Get selected leads
    const selectedCheckboxes = document.querySelectorAll('.lead-checkbox:checked');
    if (selectedCheckboxes.length === 0) {
        toastManager.error('Please select leads to redistribute');
        return;
    }

    const selectedLeadIds = Array.from(selectedCheckboxes).map(cb => parseInt(cb.dataset.leadId));

    const inputs = document.querySelectorAll('.redistribute-input');
    const total = Array.from(inputs).reduce((sum, input) => sum + parseFloat(input.value || 0), 0);

    if (Math.abs(total - 100) > 0.1) {
        toastManager.error('Distribution must total exactly 100%');
        return;
    }

    if (!confirm(`⚠️ This will reassign ${selectedLeadIds.length} selected leads to new owners.\n\nExisting assignments will be changed.\n\nContinue?`)) {
        return;
    }

    try {
        toastManager.info('Redistributing leads...', 'Please Wait');

        // Collect new percentages
        const newPercentages = [];
        inputs.forEach(input => {
            const userId = parseInt(input.dataset.userId);
            const percentage = parseFloat(input.value) || 0;
            if (percentage > 0) {
                newPercentages.push({ userId, percentage });
            }
        });

        // Execute redistribution with selected leads (Blueprint §8.4)
        const result = await campaignManager.redistributeCampaign(selectedLeadIds, newPercentages);

        await loadAllData();
        hideRedistributeInterface();
        await viewCampaignDetail(currentCampaignId);

        // Show completion notification (Blueprint §8.6)
        // Display email notification summary
        console.log('Email notification sent:', result.emailSubject);
        console.log(result.emailBody);

        let message = `📧 Email Notification: "${result.emailSubject}"\n\n`;
        message += `✅ Successfully redistributed ${result.redistributed} of ${result.total} leads`;

        if (result.cadenceReenroll && result.cadenceReenroll.length > 0) {
            message += `\n🔄 ${result.cadenceReenroll.length} lead(s) re-enrolled in cadence`;
        }

        if (result.failed > 0) {
            message += `\n\n⚠️ ${result.failed} lead(s) failed:`;
            result.errors.slice(0, 3).forEach(err => {
                message += `\n• Lead ${err.leadId}: ${err.error}`;
            });
            if (result.errors.length > 3) {
                message += `\n• ...and ${result.errors.length - 3} more (see console)`;
            }
            message += '\n\nCheck console for full email details.';
        }

        if (result.failed > 0) {
            toastManager.warning(message, 'Redistribution Partial Success');
        } else {
            toastManager.success(message, 'Redistribution Complete');
        }

    } catch (error) {
        console.error('Redistribution error:', error);
        toastManager.error('Failed to redistribute: ' + error.message);
    }
}

/**
 * Filter prospects
 */
function filterProspects() {
    const search = document.getElementById('prospectSearch').value.toLowerCase();
    const filtered = allProspects.filter(p => {
        const name = `${p.firstName} ${p.lastName}`.toLowerCase();
        const crd = p.crd.toLowerCase();
        const firm = p.firmName.toLowerCase();
        return name.includes(search) || crd.includes(search) || firm.includes(search);
    });

    // Re-render with filtered data
    const container = document.getElementById('prospectTable');
    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>CRD</th>
                    <th>Firm</th>
                    <th>AUM</th>
                    <th>GDC</th>
                    <th>State</th>
                </tr>
            </thead>
            <tbody>
                ${filtered.slice(0, 50).map(p => `
                    <tr>
                        <td><strong>${p.firstName} ${p.lastName}</strong></td>
                        <td>${p.crd}</td>
                        <td>${p.firmName}</td>
                        <td>$${(p.aum / 1000000).toFixed(1)}M</td>
                        <td>$${(p.gdc / 1000).toFixed(0)}K</td>
                        <td>${p.state}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Export prospects
 */
function exportProspects() {
    toastManager.info('Export feature coming soon!');
}

/**
 * View lead detail
 */
async function viewLeadDetail(leadId) {
    console.log('viewLeadDetail called with leadId:', leadId);

    try {
        // Check if leadManager exists
        if (!leadManager) {
            console.error('leadManager not initialized');
            toastManager.error('Lead Manager not initialized. Please refresh the page.');
            return;
        }

        currentLeadId = leadId;
        const lead = await leadManager.getLead(leadId);

        console.log('Lead retrieved:', lead);

        if (!lead) {
            toastManager.error('Lead not found');
            return;
        }

        const prospect = allProspects.find(p => p.id === lead.relatedAccountId);
        const owner = allUsers.find(u => u.id === lead.ownerId);

        // Update header
        const prospectName = prospect ? `${prospect.firstName} ${prospect.lastName}` : `Account ${lead.relatedAccountId}`;
        document.getElementById('detailLeadName').textContent = prospectName;
        document.getElementById('detailLeadSubtitle').textContent = `${lead.recordType} Lead • Created ${new Date(lead.createdDate).toLocaleDateString()}`;

        // Update metrics
        document.getElementById('detailLeadStatus').textContent = lead.leadStatus;
        document.getElementById('detailLeadOwner').textContent = owner ? owner.name : 'Unassigned';
        document.getElementById('detailLeadCampaign').textContent = lead.campaignName || 'N/A';
        document.getElementById('detailLeadCreated').textContent = new Date(lead.createdDate).toLocaleDateString();

        // Set status dropdown
        const statusSelect = document.getElementById('leadStatusSelect');
        if (statusSelect) {
            statusSelect.value = lead.leadStatus;
        } else {
            console.error('leadStatusSelect element not found');
        }

        // Show/hide convert button
        const isOpen = leadManager.OPEN_STATUSES.includes(lead.leadStatus);
        const convertBtn = document.getElementById('detailConvertBtn');
        if (convertBtn) {
            convertBtn.style.display = isOpen ? 'block' : 'none';
        } else {
            console.error('detailConvertBtn element not found');
        }

        // Check for duplicate leads
        const duplicates = await leadManager.getOpenLeadsForAccount(leadId);
        const warningDiv = document.getElementById('duplicateLeadWarning');
        if (duplicates.length > 0) {
            warningDiv.style.display = 'block';
            document.getElementById('duplicateLeadMessage').innerHTML = `
                There are <strong>${duplicates.length} other open lead(s)</strong> for the same account:
                <ul style="margin-top: 8px;">
                    ${duplicates.map(d => `<li>Lead ${d.id} - ${d.leadStatus} (${new Date(d.createdDate).toLocaleDateString()})</li>`).join('')}
                </ul>
            `;
        } else {
            warningDiv.style.display = 'none';
        }

        // Populate detail info
        const detailContainer = document.getElementById('leadDetailInfo');
        if (!detailContainer) {
            console.error('leadDetailInfo container not found!');
            throw new Error('Lead detail container not found in DOM');
        }

        console.log('Setting leadDetailInfo innerHTML...');
        detailContainer.innerHTML = `
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                <div>
                    <h4 style="margin-bottom: 12px; color: var(--gray-700);">Lead Information</h4>
                    <div class="review-row">
                        <span class="review-label">Lead ID:</span>
                        <span class="review-value">${lead.id}</span>
                    </div>
                    <div class="review-row">
                        <span class="review-label">Record Type:</span>
                        <span class="review-value">${lead.recordType}</span>
                    </div>
                    <div class="review-row">
                        <span class="review-label">Status:</span>
                        <span class="review-value"><span class="badge">${lead.leadStatus}</span></span>
                    </div>
                    <div class="review-row">
                        <span class="review-label">Owner:</span>
                        <span class="review-value">${owner ? owner.name : 'Unassigned'}</span>
                    </div>
                    <div class="review-row">
                        <span class="review-label">Campaign:</span>
                        <span class="review-value">${lead.campaignName || 'None'}</span>
                    </div>
                </div>
                <div>
                    <h4 style="margin-bottom: 12px; color: var(--gray-700);">Prospect Information</h4>
                    ${prospect ? `
                        <div class="review-row">
                            <span class="review-label">Name:</span>
                            <span class="review-value">${prospect.firstName} ${prospect.lastName}</span>
                        </div>
                        <div class="review-row">
                            <span class="review-label">Firm:</span>
                            <span class="review-value">${prospect.firmName}</span>
                        </div>
                        <div class="review-row">
                            <span class="review-label">AUM:</span>
                            <span class="review-value">$${(prospect.aum / 1000000).toFixed(1)}M</span>
                        </div>
                        <div class="review-row">
                            <span class="review-label">GDC:</span>
                            <span class="review-value">$${(prospect.gdc / 1000).toFixed(0)}K</span>
                        </div>
                        <div class="review-row">
                            <span class="review-label">Email:</span>
                            <span class="review-value">${prospect.email}</span>
                        </div>
                    ` : '<p>Prospect information not available</p>'}
                </div>
            </div>
        `;

        // Lead score breakdown
        const scoreEl = document.getElementById('leadScorePanel');
        if (scoreEl) scoreEl.innerHTML = LeadScoring.panelHtml(LeadScoring.score(lead, prospect));

        // Render cadence, team, and activity panels
        await renderCadencePanel(lead);
        await renderLeadTeamPanel(lead.id);
        await renderActivityTimeline(lead.id);

        // Reset activity form
        const actForm = document.getElementById('activityForm');
        if (actForm) actForm.style.display = 'none';

        showView('leadDetailView', true);
    } catch (error) {
        console.error('Error loading lead detail:', error);
        console.error('Error stack:', error.stack);
        toastManager.error('Failed to load lead detail: ' + error.message);

        // Show error details in the view
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = 'padding: 60px; text-align: center; color: var(--danger);';
        errorDiv.innerHTML = `
            <h2>Error Loading Lead</h2>
            <p>${error.message}</p>
            <button class="btn-primary" onclick="showView('leads', true)">← Back to Leads</button>
        `;
        const detailView = document.getElementById('leadDetailView');
        if (detailView) {
            detailView.innerHTML = '';
            detailView.appendChild(errorDiv);
            showView('leadDetailView', true);
        }
    }
}

/**
 * Update lead status from detail view
 */
async function updateLeadStatusFromDetail() {
    try {
        const newStatus = document.getElementById('leadStatusSelect').value;
        await leadManager.updateLeadStatus(currentLeadId, newStatus);

        await loadAllData();
        await viewLeadDetail(currentLeadId);

        toastManager.success(`Lead status updated to "${newStatus}"`, 'Status Updated');
    } catch (error) {
        console.error('Error updating status:', error);
        toastManager.error('Failed to update status: ' + error.message);
    }
}

/**
 * Convert lead to opportunity from detail view - Opens 3-step wizard
 */
let convertWizardStep = 1;
let convertWizardData = {};

async function convertLeadFromDetail() {
    if (!currentLeadId) return;

    // Reset wizard
    convertWizardStep = 1;
    convertWizardData = { leadId: currentLeadId };

    // Show modal at step 1
    showConvertStep(1);
    document.getElementById('convertLeadModal').style.display = 'flex';
}

function closeConvertLeadModal() {
    document.getElementById('convertLeadModal').style.display = 'none';
    convertWizardStep = 1;
    convertWizardData = {};
}

function showConvertStep(step) {
    // Hide all steps
    document.getElementById('convertStep1').style.display = 'none';
    document.getElementById('convertStep2').style.display = 'none';
    document.getElementById('convertStep3').style.display = 'none';

    // Hide all buttons
    document.getElementById('convertBackBtn').style.display = 'none';
    document.getElementById('convertNextBtn').style.display = 'none';
    document.getElementById('convertConfirmBtn').style.display = 'none';
    document.getElementById('convertIndividualBtn').style.display = 'none';

    // Show current step
    if (step === 1) {
        document.getElementById('convertStep1').style.display = 'block';
        document.getElementById('convertNextBtn').style.display = 'inline-block';
        document.getElementById('convertModalSubtitle').textContent = 'Choose conversion type';
    } else if (step === 2) {
        document.getElementById('convertStep2').style.display = 'block';
        document.getElementById('convertBackBtn').style.display = 'inline-block';
        document.getElementById('convertNextBtn').style.display = 'inline-block';
        document.getElementById('convertModalSubtitle').textContent = 'Configure group and select advisors';
        populateGroupAdvisorList();
    } else if (step === 3) {
        document.getElementById('convertStep3').style.display = 'block';
        document.getElementById('convertBackBtn').style.display = 'inline-block';

        const conversionType = document.querySelector('input[name="conversionType"]:checked').value;
        if (conversionType === 'group') {
            document.getElementById('convertConfirmBtn').style.display = 'inline-block';
            document.getElementById('convertModalSubtitle').textContent = 'Review and confirm group creation';
        } else {
            document.getElementById('convertIndividualBtn').style.display = 'inline-block';
            document.getElementById('convertModalSubtitle').textContent = 'Confirm individual conversion';
        }
    }

    convertWizardStep = step;
}

async function convertGoNext() {
    const conversionType = document.querySelector('input[name="conversionType"]:checked').value;

    if (convertWizardStep === 1) {
        if (conversionType === 'individual') {
            // Go directly to step 3 for individual
            await prepareIndividualPreview();
            showConvertStep(3);
        } else {
            // Go to step 2 for group
            await prepareGroupConfiguration();
            showConvertStep(2);
        }
    } else if (convertWizardStep === 2) {
        // Validate step 2
        const groupName = document.getElementById('groupOppName').value.trim();
        const networkName = document.getElementById('networkAccountName').value.trim();
        const selectedAdvisors = Array.from(document.querySelectorAll('.group-advisor-cb:checked')).map(cb => parseInt(cb.value));

        if (!groupName) {
            toastManager.error('Please enter a group opportunity name');
            return;
        }
        if (!networkName) {
            toastManager.error('Please enter a network account name');
            return;
        }
        if (selectedAdvisors.length === 0) {
            toastManager.error('Please select at least one secondary advisor');
            return;
        }

        // Store data
        convertWizardData.groupName = groupName;
        convertWizardData.networkAccountName = networkName;
        convertWizardData.secondaryAdvisorIds = selectedAdvisors;

        // Go to preview
        await prepareGroupPreview();
        showConvertStep(3);
    }
}

function convertGoBack() {
    if (convertWizardStep === 2) {
        showConvertStep(1);
    } else if (convertWizardStep === 3) {
        const conversionType = document.querySelector('input[name="conversionType"]:checked').value;
        if (conversionType === 'group') {
            showConvertStep(2);
        } else {
            showConvertStep(1);
        }
    }
}

async function prepareGroupConfiguration() {
    const lead = await leadManager.getLead(convertWizardData.leadId);
    const person = allProspects.find(p => p.id === lead.relatedAccountId);

    // Set default names
    const defaultGroupName = `${person.firstName} ${person.lastName} Group`;
    const defaultNetworkName = `${person.firstName} ${person.lastName} Network`;

    document.getElementById('groupOppName').value = defaultGroupName;
    document.getElementById('networkAccountName').value = defaultNetworkName;
}

async function populateGroupAdvisorList() {
    const container = document.getElementById('groupAdvisorList');
    const lead = await leadManager.getLead(convertWizardData.leadId);

    // Filter out the primary advisor
    const availableProspects = allProspects.filter(p => p.id !== lead.relatedAccountId);

    if (availableProspects.length === 0) {
        container.innerHTML = '<div class="empty-message">No other prospects available</div>';
        return;
    }

    // Get all leads to check for existing leads
    const allLeadsData = await leadManager.db.getAll('leads');

    container.innerHTML = availableProspects.map(person => {
        const hasLead = allLeadsData.some(l =>
            l.relatedAccountId === person.id &&
            l.recordType === 'AR' &&
            !l.conversionFlag &&
            !['Closed', 'Closed - Not Converted', 'Cancelled'].includes(l.leadStatus)
        );

        const hasActiveOpp = person.activeAR;
        const isWalledOff = person.wallOff;

        let statusBadge = '';
        let disabledAttr = '';

        if (isWalledOff) {
            statusBadge = '<span class="group-advisor-status status-warning">⚠️ Walled Off</span>';
            disabledAttr = 'disabled';
        } else if (hasActiveOpp) {
            statusBadge = '<span class="group-advisor-status status-warning">⚠️ Has Active Opp</span>';
            disabledAttr = 'disabled';
        } else if (hasLead) {
            statusBadge = '<span class="group-advisor-status status-has-lead">📋 Has Lead</span>';
        } else {
            statusBadge = '<span class="group-advisor-status status-no-lead">Account Only</span>';
        }

        const aum = person.aum ? `$${(person.aum / 1000000).toFixed(1)}M` : '—';

        return `
            <div class="group-advisor-item">
                <input type="checkbox" value="${person.id}" class="group-advisor-cb" ${disabledAttr}>
                <div class="group-advisor-info">
                    <div class="group-advisor-name">${person.firstName} ${person.lastName}</div>
                    <div class="group-advisor-meta">${person.firmName || 'No firm'} • AUM: ${aum}</div>
                </div>
                ${statusBadge}
            </div>
        `;
    }).join('');

    // Add search functionality
    document.getElementById('groupAdvisorSearch').oninput = (e) => {
        const search = e.target.value.toLowerCase();
        document.querySelectorAll('.group-advisor-item').forEach(item => {
            const name = item.querySelector('.group-advisor-name').textContent.toLowerCase();
            item.style.display = name.includes(search) ? 'flex' : 'none';
        });
    };
}

async function prepareIndividualPreview() {
    const summary = document.getElementById('groupPreviewSummary');
    const lead = await leadManager.getLead(convertWizardData.leadId);
    const person = allProspects.find(p => p.id === lead.relatedAccountId);

    summary.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
                <div style="font-weight: 600; font-size: 16px; margin-bottom: 4px; color: #1c1917;">Individual Opportunity</div>
                <div style="color: #57534e;">${person.firstName} ${person.lastName}</div>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 14px; color: #57534e;">Stage</div>
                <div style="font-weight: 600; color: #1c1917;">1 - Discovery</div>
            </div>
        </div>
    `;

    const aum = person.aum || 0;
    const gdc = person.gdc || 0;

    document.getElementById('groupProcessableTable').innerHTML = `
        <tr>
            <td>${person.firstName} ${person.lastName}</td>
            <td>Lead #${lead.id}</td>
            <td>$${(aum / 1000000).toFixed(1)}M</td>
            <td>${lead.id}</td>
        </tr>
    `;

    document.getElementById('groupSkippedSection').style.display = 'none';
}

async function prepareGroupPreview() {
    const validation = await opportunityManager.validateAdvisorsForGroup(
        convertWizardData.leadId,
        convertWizardData.secondaryAdvisorIds
    );

    // Summary
    const totalAUM = validation.processable.reduce((sum, p) => sum + (p.aum || 0), 0);
    const totalGDC = validation.processable.reduce((sum, p) => sum + (p.gdc || 0), 0);

    document.getElementById('groupPreviewSummary').innerHTML = `
        <div style="margin-bottom: 16px;">
            <div style="font-weight: 600; font-size: 16px; margin-bottom: 4px; color: #1c1917;">Group: ${convertWizardData.groupName}</div>
            <div style="color: #57534e;">Network Account: ${convertWizardData.networkAccountName}</div>
        </div>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;">
            <div>
                <div style="font-size: 14px; color: #57534e;">Advisors</div>
                <div style="font-weight: 600; font-size: 20px; color: #1c1917;">${validation.processable.length}</div>
            </div>
            <div>
                <div style="font-size: 14px; color: #57534e;">Total AUM</div>
                <div style="font-weight: 600; font-size: 20px; color: #1c1917;">$${(totalAUM / 1000000).toFixed(1)}M</div>
            </div>
            <div>
                <div style="font-size: 14px; color: #57534e;">Total GDC</div>
                <div style="font-weight: 600; font-size: 20px; color: #1c1917;">$${(totalGDC / 1000000).toFixed(1)}M</div>
            </div>
        </div>
    `;

    // Processable table
    document.getElementById('groupProcessableTable').innerHTML = validation.processable.map(p => `
        <tr>
            <td>
                ${p.name}
                ${p.isPrimary ? '<span class="badge badge-primary" style="margin-left: 8px;">Primary</span>' : ''}
            </td>
            <td>${p.source}</td>
            <td>$${(p.aum / 1000000).toFixed(1)}M</td>
            <td>${p.leadId ? `#${p.leadId}` : '—'}</td>
        </tr>
    `).join('');

    // Skipped table
    if (validation.skipped.length > 0) {
        document.getElementById('groupSkippedSection').style.display = 'block';
        document.getElementById('groupSkippedTable').innerHTML = validation.skipped.map(s => `
            <tr>
                <td>${s.name}</td>
                <td><span class="badge badge-warning">${s.reason}</span></td>
            </tr>
        `).join('');
    } else {
        document.getElementById('groupSkippedSection').style.display = 'none';
    }
}

async function confirmConvertIndividual() {
    try {
        toastManager.info('Converting lead...', 'Please Wait');

        const opportunity = await leadManager.convertLead(convertWizardData.leadId);

        await loadAllData();

        closeConvertLeadModal();

        toastManager.success(
            `Lead converted successfully!\n\nOpportunity "${opportunity.name}" created at stage "${opportunity.stageName}"`,
            'Conversion Complete'
        );

        // Show opportunity detail
        viewOpportunityDetail(opportunity.id);
        showView('opportunities', true);
    } catch (error) {
        console.error('Conversion error:', error);
        toastManager.error('Failed to convert lead: ' + error.message);
    }
}

async function confirmConvertLead() {
    try {
        toastManager.info('Creating group opportunity...', 'Please Wait');

        const result = await opportunityManager.createGroupOpportunityFromLead({
            sourceLeadId: convertWizardData.leadId,
            secondaryAdvisorIds: convertWizardData.secondaryAdvisorIds,
            groupStage: '1 - Discovery',
            ownerId: null, // Will use current user
            groupName: convertWizardData.groupName,
            networkAccountName: convertWizardData.networkAccountName
        });

        await loadAllData();

        closeConvertLeadModal();

        const skippedMsg = result.skipped.length > 0
            ? `\n\n⚠️ ${result.skipped.length} advisor(s) were skipped.`
            : '';

        toastManager.success(
            `Group opportunity created successfully!\n\n` +
            `✓ ${result.children.length} advisor opportunities created\n` +
            `✓ Total AUM: $${(result.totals.aum / 1000000).toFixed(1)}M\n` +
            `✓ Total GDC: $${(result.totals.gdc / 1000000).toFixed(1)}M` +
            skippedMsg,
            'Group Created'
        );

        // Show group opportunity detail
        viewOpportunityDetail(result.group.id);
        showView('opportunities', true);
    } catch (error) {
        console.error('Group creation error:', error);
        toastManager.error('Failed to create group opportunity: ' + error.message);
    }
}

// =====================================================================
// LEAD CADENCE / TEAM / ACTIVITY PANELS
// =====================================================================

const ACTIVITY_ICONS = { Call: '📞', Email: '✉️', Meeting: '🤝', Note: '📝', Task: '✅' };

async function renderCadencePanel(lead) {
    const el = document.getElementById('leadCadencePanel');
    if (!el) return;
    const removed = !!lead.removedFromCadence;
    const stamp = lead.dateRemovedFromCadence ? new Date(lead.dateRemovedFromCadence).toLocaleDateString() : null;
    const t = lead.cadenceTracker;
    const stateCls = { Running: 'badge-active', Paused: 'badge-draft', Removed: 'badge-closed', Completed: 'badge-completed' };
    const fmt = d => d ? new Date(d).toLocaleDateString() : '—';

    let tracker = '<p style="color: var(--gray-500); margin: 0 0 8px;">Not enrolled in a cadence. Leads are enrolled when their campaign (with a cadence) is distributed.</p>';
    if (t) {
        const total = (t.steps || []).length;
        const done = Math.min(t.stepIndex || 0, total);
        const next = t.steps && t.steps[t.stepIndex];
        const steps = (t.steps || []).map((st, i) => `
            <li class="${i < done ? 'done' : (i === done && t.state !== 'Completed' ? 'current' : '')}">
                <span>Day ${st.day}</span>${st.type}: ${st.subject}
            </li>`).join('');
        const hist = (t.history || []).slice(-5).reverse().map(h => `
            <li><span>${new Date(h.at).toLocaleDateString()}</span><b>${h.action}</b>${h.note ? ' — ' + h.note : ''}</li>`).join('');
        tracker = `
        <div class="review-row"><span class="review-label">Cadence:</span><span class="review-value">${t.cadenceName}</span></div>
        <div class="review-row"><span class="review-label">State:</span><span class="review-value"><span class="badge ${stateCls[t.state] || ''}">${t.state}</span></span></div>
        <div class="review-row"><span class="review-label">Progress:</span><span class="review-value">${done} of ${total} steps issued</span></div>
        ${t.state === 'Running' && next ? `<div class="review-row"><span class="review-label">Next step:</span><span class="review-value">${next.type} — due ${fmt(t.nextStepDue)}</span></div>` : ''}
        <div class="cadence-progress"><i style="width:${total ? Math.round(done / total * 100) : 0}%"></i></div>
        <details class="cadence-details"><summary>Steps</summary><ol class="cadence-steps">${steps}</ol></details>
        ${hist ? `<details class="cadence-details"><summary>History</summary><ul class="cadence-history">${hist}</ul></details>` : ''}`;
    }

    el.innerHTML = `
        ${tracker}
        ${stamp ? `<div class="review-row"><span class="review-label">Removed On:</span><span class="review-value">${stamp}</span></div>` : ''}
        <div style="margin-top: 12px;">
            <button class="btn-sm ${removed ? 'btn-secondary' : 'btn-primary'}" onclick="toggleCadence(${lead.id}, ${!removed})">
                ${removed ? '↩️ Re-enroll in Cadence' : '⏹️ Remove from Cadence'}
            </button>
        </div>
        <p style="margin-top: 10px; font-size: 12px; color: var(--gray-500);">Paused automatically while the lead is On Hold / Pending Info or has an open opportunity; removed when a meeting is scheduled or the lead closes (§11.3).</p>
    `;
}

async function toggleCadence(leadId, remove) {
    try {
        await leadManager.setRemoveFromCadence(leadId, remove);
        toastManager.success(remove ? 'Lead removed from cadence' : 'Lead re-enrolled in cadence');
        await loadAllData();
        viewLeadDetail(leadId);
    } catch (e) {
        toastManager.error('Failed to update cadence: ' + e.message);
    }
}

async function renderLeadTeamPanel(leadId) {
    const el = document.getElementById('leadTeamPanel');
    if (!el) return;
    const team = await leadManager.getLeadTeamMembers(leadId);
    if (team.length === 0) {
        el.innerHTML = '<p style="color: var(--gray-500);">No team members found.</p>';
        return;
    }
    el.innerHTML = team.map(m => `
        <div class="review-row">
            <span class="review-label">${m.name}</span>
            <span class="review-value"><span class="badge badge-draft">${m.role}</span> ${m.region || ''}</span>
        </div>
    `).join('');
}

async function renderActivityTimeline(leadId) {
    const el = document.getElementById('activityTimeline');
    if (!el) return;
    const acts = await leadManager.getActivitiesFor('lead', leadId);
    if (acts.length === 0) {
        el.innerHTML = '<p style="color: var(--gray-500); padding: 12px 0;">No activities logged yet. Click "Log Activity" to add one.</p>';
        return;
    }
    el.innerHTML = acts.map(a => {
        const owner = allUsers.find(u => u.id === a.ownerId);
        const isOpenTask = a.activityType === 'Task' && a.status === 'Open';
        return `
        <div style="display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--gray-200);">
            <div style="font-size: 20px;">${ACTIVITY_ICONS[a.activityType] || '•'}</div>
            <div style="flex: 1;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <strong>${a.subject || a.activityType}</strong>
                    <span style="font-size: 12px; color: var(--gray-500);">${new Date(a.activityDate).toLocaleString()}</span>
                </div>
                ${a.description ? `<p style="margin: 4px 0; color: var(--gray-700);">${a.description}</p>` : ''}
                <div style="font-size: 12px; color: var(--gray-500);">
                    ${a.activityType}${a.subtype ? ' · ' + a.subtype : ''}
                    ${owner ? ' · ' + owner.name : ''}
                    ${a.activityType === 'Task' ? ` · <span class="badge ${a.status === 'Completed' ? 'badge-active' : 'badge-draft'}">${a.status}</span>` : ''}
                    ${a.dueDate ? ' · Due ' + new Date(a.dueDate).toLocaleDateString() : ''}
                </div>
            </div>
            <div style="display: flex; gap: 6px; align-items: flex-start;">
                ${isOpenTask ? `<button class="action-btn" onclick="completeActivity(${a.id}, ${leadId})">Complete</button>` : ''}
                <button class="action-btn" onclick="removeActivity(${a.id}, ${leadId})">Delete</button>
            </div>
        </div>`;
    }).join('');
}

function toggleActivityForm() {
    const form = document.getElementById('activityForm');
    if (!form) return;
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
    if (form.style.display === 'block') {
        document.getElementById('activitySubject').value = '';
        document.getElementById('activityDescription').value = '';
        document.getElementById('activityType').value = 'Call';
        onActivityTypeChange();
    }
}

function onActivityTypeChange() {
    const type = document.getElementById('activityType').value;
    document.getElementById('activityDueField').style.display = type === 'Task' ? 'block' : 'none';
}

async function saveActivity() {
    if (!currentLeadId) return;
    const type = document.getElementById('activityType').value;
    const subject = document.getElementById('activitySubject').value.trim();
    const description = document.getElementById('activityDescription').value.trim();
    const dueDate = document.getElementById('activityDueDate').value;

    if (!subject) {
        toastManager.warning('Please enter a subject');
        return;
    }
    try {
        const lead = await leadManager.getLead(currentLeadId);
        await leadManager.createActivity({
            activityType: type,
            relatedType: 'lead',
            relatedId: currentLeadId,
            subject,
            description,
            dueDate: type === 'Task' && dueDate ? new Date(dueDate).toISOString() : null,
            ownerId: lead ? lead.ownerId : null
        });
        toastManager.success('Activity logged');
        toggleActivityForm();
        await renderActivityTimeline(currentLeadId);
    } catch (e) {
        toastManager.error('Failed to log activity: ' + e.message);
    }
}

async function completeActivity(activityId, leadId) {
    try {
        await leadManager.completeTask(activityId);
        toastManager.success('Task completed');
        await renderActivityTimeline(leadId);
    } catch (e) {
        toastManager.error('Failed: ' + e.message);
    }
}

async function removeActivity(activityId, leadId) {
    if (!confirm('Delete this activity?')) return;
    try {
        await leadManager.deleteActivity(activityId);
        toastManager.success('Activity deleted');
        await renderActivityTimeline(leadId);
    } catch (e) {
        toastManager.error('Failed: ' + e.message);
    }
}

// =====================================================================
// CREATE REFERRAL
// =====================================================================

let selectedReferralMatch = null;

function showCreateReferral() {
    selectedReferralMatch = null;
    document.querySelector('input[name="referralType"][value="ORF_Referral"]').checked = true;
    renderReferralFormFields();
    document.getElementById('referralMatchPreview').innerHTML = '';
    showView('createReferralView', true);
}

function onReferralTypeChange() {
    selectedReferralMatch = null;
    renderReferralFormFields();
    document.getElementById('referralMatchPreview').innerHTML = '';
}

function getSelectedReferralType() {
    return document.querySelector('input[name="referralType"]:checked').value;
}

function renderReferralFormFields() {
    const type = getSelectedReferralType();
    const ownerOptions = allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    let typeFields = '';
    if (type === 'ORF_Referral') {
        typeFields = `
            <div class="form-field"><label>Referred CRD Number</label><input type="text" id="refCRD" placeholder="e.g. CRD100001"></div>
            <div class="form-field"><label>ORF Contact</label><input type="text" id="refORFContact" placeholder="Partner contact name"></div>
            <div class="form-field"><label>ORF Account / Firm</label><input type="text" id="refORFAccount" placeholder="Partner firm"></div>
        `;
    } else if (type === 'Advisor_Referral') {
        typeFields = `
            <div class="form-field"><label>Referring Advisor Rep ID</label><input type="text" id="refAdvisorRepId" placeholder="Master Rep ID"></div>
            <div class="form-field"><label>Referring Advisor Email</label><input type="email" id="refAdvisorEmail" placeholder="advisor@firm.com"></div>
            <div class="form-field"><label>Referring Advisor Phone</label><input type="text" id="refAdvisorPhone" placeholder="555-0000"></div>
        `;
    } else {
        typeFields = `
            <div class="form-field"><label>Internal Referrer</label><select id="refInternalReferrer"><option value="">Select employee...</option>${ownerOptions}</select></div>
        `;
    }

    document.getElementById('referralFormFields').innerHTML = `
        <div class="form-field"><label>Referred Person Email</label><input type="email" id="refEmail" placeholder="person@firm.com" oninput="selectedReferralMatch=null"></div>
        <div class="form-field"><label>Referred Person Cell Phone</label><input type="text" id="refPhone" placeholder="555-0000" oninput="selectedReferralMatch=null"></div>
        ${typeFields}
        <div class="form-field"><label>Position</label><input type="text" id="refPosition" placeholder="e.g. Financial Advisor"></div>
        <div class="form-field"><label>Owner</label><select id="refOwner"><option value="">Unassigned</option>${ownerOptions}</select></div>
        <div class="form-field full-width"><label>Notes</label><textarea id="refNotes" rows="2" placeholder="Context..."></textarea></div>
    `;
}

function collectReferralData() {
    const type = getSelectedReferralType();
    const data = {
        recordType: type,
        referralEmail: document.getElementById('refEmail')?.value.trim() || null,
        referralCellPhone: document.getElementById('refPhone')?.value.trim() || null,
        position: document.getElementById('refPosition')?.value.trim() || null,
        notes: document.getElementById('refNotes')?.value.trim() || null,
        ownerId: document.getElementById('refOwner')?.value ? parseInt(document.getElementById('refOwner').value) : null
    };
    if (type === 'ORF_Referral') {
        data.referralCRDNumber = document.getElementById('refCRD')?.value.trim() || null;
        data.orfContact = document.getElementById('refORFContact')?.value.trim() || null;
        data.orfAccount = document.getElementById('refORFAccount')?.value.trim() || null;
    } else if (type === 'Advisor_Referral') {
        data.advisorMasterRepID = document.getElementById('refAdvisorRepId')?.value.trim() || null;
        data.advisorEmail = document.getElementById('refAdvisorEmail')?.value.trim() || null;
        data.advisorPhone = document.getElementById('refAdvisorPhone')?.value.trim() || null;
    } else {
        const ir = document.getElementById('refInternalReferrer')?.value;
        data.internalReferrer = ir ? parseInt(ir) : null;
    }
    return data;
}

async function previewReferralMatch() {
    const data = collectReferralData();
    const preview = document.getElementById('referralMatchPreview');
    if (data.recordType === 'InternalReferral') {
        preview.innerHTML = '<p style="color: var(--gray-500);">Internal referrals are not auto-matched (§4.1).</p>';
        return;
    }
    const result = await leadManager.getReferralMatchCandidates(data);
    if (result.candidates.length === 0) {
        preview.innerHTML = '<div style="padding: 12px; background: var(--gray-50); border-radius: 6px;">No matching Person found. The referral will be saved unmatched.</div>';
    } else if (result.candidates.length === 1) {
        const p = result.candidates[0];
        selectedReferralMatch = p.id;
        preview.innerHTML = `<div style="padding: 12px; background: #d1fae5; border-radius: 6px;">✅ Matched to <strong>${p.firstName} ${p.lastName}</strong> (${p.firmName}, ${p.crd})</div>`;
    } else {
        preview.innerHTML = `
            <div style="padding: 12px; background: #fef3c7; border-radius: 6px;">
                <strong>⚠️ Multiple matches — select the correct Person (§7.1):</strong>
                <div style="margin-top: 8px;">
                    ${result.candidates.map(p => `
                        <label style="display: block; padding: 6px 0;">
                            <input type="radio" name="matchCandidate" value="${p.id}" onchange="selectedReferralMatch=${p.id}">
                            ${p.firstName} ${p.lastName} — ${p.firmName} (${p.crd}, ${p.email})
                        </label>
                    `).join('')}
                </div>
            </div>`;
    }
}

async function saveReferral() {
    const data = collectReferralData();
    if (!data.referralEmail && !data.referralCellPhone && data.recordType !== 'InternalReferral' && !data.referralCRDNumber) {
        toastManager.warning('Enter at least an email, phone, or CRD for the referred person');
        return;
    }
    if (selectedReferralMatch) data.accountName = selectedReferralMatch;
    try {
        await leadManager.createReferral(data);
        toastManager.success('Referral created');
        selectedReferralMatch = null;
        await loadAllData();
        showView('referrals', true);
    } catch (e) {
        toastManager.error('Failed to create referral: ' + e.message);
    }
}

// =====================================================================
// REFERRAL DETAIL
// =====================================================================

let currentReferralId = null;
const DECLINE_REASONS = [
    'Wall Off',
    'Active Opportunity (Past Stage 3)',
    'Active Opportunity (Sales Team Deny)',
    'ORF Coverage (30-day window)',
    'ORF Coverage (9-month window)'
];

async function viewReferralDetail(referralId) {
    try {
        currentReferralId = referralId;
        const ref = await leadManager.getReferral(referralId);
        if (!ref) { toastManager.error('Referral not found'); return; }

        const person = ref.accountName ? allProspects.find(p => p.id === ref.accountName) : null;
        const owner = allUsers.find(u => u.id === ref.ownerId);
        const personName = person ? `${person.firstName} ${person.lastName}` : (ref.referralEmail || 'Unmatched');

        document.getElementById('detailReferralName').textContent = personName;
        document.getElementById('detailReferralSubtitle').textContent = `${ref.recordType.replace('_', ' ')} • Created ${new Date(ref.createdDate).toLocaleDateString()}`;
        document.getElementById('detailReferralStatus').textContent = ref.referralStatus;
        document.getElementById('detailReferralType').textContent = ref.recordType.replace('_Referral', '').replace('Referral', 'Internal');
        document.getElementById('detailReferralOwner').textContent = owner ? owner.name : 'Unassigned';
        document.getElementById('detailReferralCreated').textContent = new Date(ref.createdDate).toLocaleDateString();

        renderReferralActions(ref);
        renderReferralInfo(ref, person);
        await renderReferralTasks(referralId);

        showView('referralDetailView', true);
    } catch (e) {
        console.error('Error loading referral detail:', e);
        toastManager.error('Failed to load referral: ' + e.message);
    }
}

function renderReferralActions(ref) {
    const el = document.getElementById('referralActions');
    const status = ref.referralStatus;
    let buttons = '';

    if (status === 'Open') {
        buttons += `<button class="btn-primary" onclick="assignReferralAction(${ref.id})">✅ Assign (Accept)</button>`;
    }
    if (status === 'Open' || status === 'Assigned') {
        buttons += `<button class="btn-primary" onclick="convertReferralAction(${ref.id})">💰 Convert to Qualified</button>`;
        buttons += `
            <div style="display: inline-flex; gap: 8px; align-items: center; margin-left: 12px;">
                <select id="declineReason" class="form-control" style="width: 280px;">
                    ${DECLINE_REASONS.map(r => `<option value="${r}">${r}</option>`).join('')}
                </select>
                <button class="btn-secondary" onclick="declineReferralAction(${ref.id})">🚫 Decline</button>
            </div>`;
    }
    if (status === 'Closed-Qualified' || status === 'Closed-Unqualified') {
        buttons = `<span class="badge ${status === 'Closed-Qualified' ? 'badge-active' : 'badge-closed'}">${status}</span>
                   ${ref.reasonForDecline ? ` — ${ref.reasonForDecline}` : ''}`;
    }
    el.innerHTML = `<div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">${buttons}</div>
        <p style="margin-top: 10px; font-size: 12px; color: var(--gray-500);">Decision emails are out of browser scope (§9); the ORF acceptance task is created on Assign.</p>`;
}

function renderReferralInfo(ref, person) {
    const el = document.getElementById('referralDetailInfo');
    const linkedLead = allLeads.find(l => l.recruitingReferralID === ref.id);
    el.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
            <div>
                <h4 style="margin-bottom: 12px; color: var(--gray-700);">Referred Person</h4>
                ${person ? `
                    <div class="review-row"><span class="review-label">Name:</span><span class="review-value">${person.firstName} ${person.lastName}</span></div>
                    <div class="review-row"><span class="review-label">Firm:</span><span class="review-value">${person.firmName}</span></div>
                    <div class="review-row"><span class="review-label">CRD:</span><span class="review-value">${person.crd}</span></div>
                ` : '<p style="color: var(--gray-500);">Unmatched</p>'}
                <div class="review-row"><span class="review-label">Email:</span><span class="review-value">${ref.referralEmail || '-'}</span></div>
                <div class="review-row"><span class="review-label">Phone:</span><span class="review-value">${ref.referralCellPhone || '-'}</span></div>
            </div>
            <div>
                <h4 style="margin-bottom: 12px; color: var(--gray-700);">Referral Source</h4>
                ${ref.recordType === 'ORF_Referral' ? `
                    <div class="review-row"><span class="review-label">ORF Contact:</span><span class="review-value">${ref.orfContact || '-'}</span></div>
                    <div class="review-row"><span class="review-label">ORF Account:</span><span class="review-value">${ref.orfAccount || '-'}</span></div>
                    <div class="review-row"><span class="review-label">CRD Key:</span><span class="review-value">${ref.referralCRDNumber || '-'}</span></div>
                ` : ''}
                ${ref.recordType === 'Advisor_Referral' ? `
                    <div class="review-row"><span class="review-label">Advisor Rep ID:</span><span class="review-value">${ref.advisorMasterRepID || '-'}</span></div>
                    <div class="review-row"><span class="review-label">Advisor Email:</span><span class="review-value">${ref.advisorEmail || '-'}</span></div>
                ` : ''}
                ${ref.recordType === 'InternalReferral' ? `
                    <div class="review-row"><span class="review-label">Internal Referrer:</span><span class="review-value">${(allUsers.find(u => u.id === ref.internalReferrer) || {}).name || '-'}</span></div>
                ` : ''}
                <div class="review-row"><span class="review-label">Position:</span><span class="review-value">${ref.position || '-'}</span></div>
                <div class="review-row"><span class="review-label">Linked Lead:</span><span class="review-value">${linkedLead ? `#${linkedLead.id} (${linkedLead.leadStatus})` : 'None'}</span></div>
            </div>
        </div>
        ${ref.notes ? `<div style="margin-top: 16px;"><strong>Notes:</strong> ${ref.notes}</div>` : ''}
    `;
}

async function renderReferralTasks(referralId) {
    const el = document.getElementById('referralTasks');
    const tasks = await leadManager.getActivitiesFor('referral', referralId);
    if (tasks.length === 0) {
        el.innerHTML = '<p style="color: var(--gray-500);">No tasks. Assigning an ORF referral creates an acceptance task (§9).</p>';
        return;
    }
    el.innerHTML = tasks.map(t => `
        <div class="review-row">
            <span class="review-label">${ACTIVITY_ICONS[t.activityType] || '•'} ${t.subject}</span>
            <span class="review-value">
                <span class="badge ${t.status === 'Completed' ? 'badge-active' : 'badge-draft'}">${t.status}</span>
                ${t.dueDate ? ' Due ' + new Date(t.dueDate).toLocaleDateString() : ''}
                ${t.status === 'Open' ? ` <button class="action-btn" onclick="completeReferralTask(${t.id}, ${referralId})">Complete</button>` : ''}
            </span>
        </div>
    `).join('');
}

async function completeReferralTask(taskId, referralId) {
    try {
        await leadManager.completeTask(taskId);
        toastManager.success('Task completed');
        await renderReferralTasks(referralId);
    } catch (e) {
        toastManager.error('Failed: ' + e.message);
    }
}

async function assignReferralAction(referralId) {
    try {
        await leadManager.assignReferral(referralId);
        toastManager.success('Referral assigned; acceptance task created');
        await loadAllData();
        viewReferralDetail(referralId);
    } catch (e) {
        toastManager.error('Failed to assign: ' + e.message);
    }
}

async function convertReferralAction(referralId) {
    try {
        await leadManager.convertReferral(referralId);
        toastManager.success('Referral converted to Closed-Qualified');
        await loadAllData();
        viewReferralDetail(referralId);
    } catch (e) {
        toastManager.warning(e.message, 'Conversion Blocked');
    }
}

async function declineReferralAction(referralId) {
    const reason = document.getElementById('declineReason')?.value;
    if (!reason) { toastManager.warning('Select a decline reason'); return; }
    try {
        await leadManager.updateReferralStatus(referralId, 'Closed-Unqualified', reason);
        toastManager.success('Referral declined: ' + reason);
        await loadAllData();
        viewReferralDetail(referralId);
    } catch (e) {
        toastManager.error('Failed to decline: ' + e.message);
    }
}

// =====================================================================
// OPPORTUNITY MANAGEMENT (Blueprint opportunity-management-blueprint.md)
// =====================================================================

let currentOpportunityId = null;

const OPP_STAGES = ['1 - Discovery', '2 - Solutioning', '3 - Closing', '4 - Committed', 'Closed - Joined', 'Closed - Lost'];

/**
 * View opportunity detail page - Comprehensive layout with all fields
 */
function renderWallOffBanner(opp) {
    const el = document.getElementById('oppWallOffBanner');
    if (!el) return;
    const info = automationManager ? automationManager.getWallOffBanner(opp, allOpportunities, allProspects) : null;
    if (!info) { el.style.display = 'none'; el.innerHTML = ''; return; }
    const lines = [];
    if (info.accountWalled) lines.push('This advisor is <b>walled off</b> at the account level.');
    if (info.others.length) {
        lines.push(`Wall-off has been triggered on ${info.others.length === 1 ? 'another opportunity' : info.others.length + ' other opportunities'} for this advisor: ` +
            info.others.map(o => `<a href="#" onclick="viewOpportunityDetail(${o.id}); return false;">${o.name}</a> (${o.recordType}, ${o.stageName})`).join(', ') + '.');
    }
    el.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M12 8v4M12 16h.01"/></svg>
        <div><strong>Compliance wall-off</strong><div>${lines.join('<br>')} Do not share information across these opportunities.</div></div>`;
    el.style.display = 'flex';
}

async function runCadenceStepsNow() {
    const out = document.getElementById('adminJobResult');
    try {
        const r = await cadenceManager.processDueSteps();
        await loadAllData();
        const msg = `Cadence run complete: ${r.created} task(s) created, ${r.completed} cadence(s) completed.`;
        if (out) out.innerHTML = `<div class="admin-result-ok">${msg}</div>`;
        toastManager.success(msg, 'Cadence');
    } catch (e) {
        console.error(e);
        toastManager.error('Cadence run failed: ' + e.message);
    }
}

async function runBDForCleanup() {
    const out = document.getElementById('adminJobResult');
    try {
        const r = await automationManager.dedupeBDForRelationships();
        const name = id => { const p = allProspects.find(x => x.id === id); return p ? `${p.firstName} ${p.lastName}` : `Account ${id}`; };
        const rows = r.marked.map(m => `<tr><td>${name(m.accountId)}</td><td>${m.relatedAccountName}</td><td>${m.startDate || '—'}</td><td><span class="badge ${m.priorFirm === 'BD Yes' ? 'badge-active' : 'badge-draft'}">${m.priorFirm}</span></td></tr>`).join('');
        if (out) out.innerHTML = `
            <div class="admin-result-ok">Examined ${r.examined} integration "BD For" record(s) across ${r.advisors} advisor(s): kept ${r.kept} current, marked ${r.marked.length} older duplicate(s).</div>
            ${rows ? `<table class="data-table"><thead><tr><th>Advisor</th><th>Firm</th><th>Start date</th><th>Prior Firm</th></tr></thead><tbody>${rows}</tbody></table>` : ''}`;
        toastManager.success(`${r.marked.length} duplicate relationship(s) marked`, 'BD-For Cleanup');
    } catch (e) {
        console.error(e);
        toastManager.error('BD-For cleanup failed: ' + e.message);
    }
}

async function viewOpportunityDetail(opportunityId) {
    try {
        currentOpportunityId = opportunityId;
        const opp = await opportunityManager.getOpportunity(opportunityId);
        if (!opp) { toastManager.error('Opportunity not found'); return; }

        const account = allProspects.find(p => p.id === opp.account);
        const owner = allUsers.find(u => u.id === opp.ownerId);

        // Header
        document.getElementById('oppDetailName').textContent = opp.name;
        document.getElementById('oppDetailSubtitle').textContent = `${opp.recordType} Opportunity • ${account ? account.firmName : ''}`;

        // Wall-off banner (§15.2)
        renderWallOffBanner(opp);

        // Stage strip
        renderOppStageStrip(opp);

        // Render all sections
        renderOppDiscovery(opp, account, owner);
        renderOppTimeline(opp);
        renderOppFinancials(opp);
        renderOppTerritory(opp);
        renderOppCurrentFirm(opp);
        renderOppIntelligence(opp);
        renderOppLeadSource(opp);

        // Stage gate requirements
        await renderStageGate(opp);

        // Due diligence timeline
        await renderDDTimeline(opp);

        // Group children (if AR Group)
        if (opp.recordType === 'AR Group') {
            document.getElementById('groupChildrenCard').style.display = 'block';
            await renderGroupChildren(opp);
        } else {
            document.getElementById('groupChildrenCard').style.display = 'none';
        }

        // Linked Loans
        await renderOppLinkedLoans(opp);

        // Linked Cases
        renderOppLinkedCases(opp.id);

        // Actions
        renderOppActions(opp);

        showView('opportunityDetailView', true);
    } catch (e) {
        console.error('Error loading opportunity detail:', e);
        toastManager.error('Failed to load opportunity: ' + e.message);
    }
}

function backToOpportunityList() {
    showView('opportunities');
}

/**
 * Render stage progression strip
 */
function renderOppStageStrip(opp) {
    const container = document.getElementById('oppStageStrip');
    const currentIdx = OPP_STAGES.indexOf(opp.stageName);

    container.innerHTML = OPP_STAGES.map((stage, idx) => {
        let className = 'opp-stage-item';
        if (stage === opp.stageName) {
            if (stage === 'Closed - Lost') className += ' closed-lost';
            else if (stage === 'Closed - Joined') className += ' closed-joined';
            else className += ' active';
        } else if (idx < currentIdx && opp.stageName !== 'Closed - Lost') {
            className += ' completed';
        }
        const num = idx < 4 ? idx + 1 : (stage === 'Closed - Joined' ? '✓' : '✗');
        return `
            <div class="${className}">
                <span class="opp-stage-num">${num}</span>
                ${stage}
            </div>
        `;
    }).join('');
}

/**
 * Render Discovery Information section
 */
function renderOppDiscovery(opp, account, owner) {
    const container = document.getElementById('oppDiscoveryContent');
    const sourceLead = allLeads.find(l => l.id === opp.leadId);
    const val = (v) => v ? v : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">Account</span>
            <span class="value">${account ? `${account.firstName} ${account.lastName}` : '<span class="empty">—</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Record Type</span>
            <span class="value"><span class="badge badge-${opp.recordType === 'AR Group' ? 'ar' : opp.recordType.toLowerCase()}">${opp.recordType}</span></span>
        </div>
        <div class="detail-item">
            <span class="label">Owner</span>
            <span class="value">${owner ? owner.name : '<span class="empty">Unassigned</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Stage</span>
            <span class="value">${opp.stageName}</span>
        </div>
        <div class="detail-item">
            <span class="label">Affiliation Model</span>
            <span class="value">${val(opp.affiliationModel)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Affiliation Model Details</span>
            <span class="value">${val(opp.affiliationModelDetails)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Pipeline Health</span>
            <span class="value">${opp.healthyPipeline === false ? '<span style="color: var(--warning);">⚠️ Unhealthy</span>' : '<span style="color: var(--success);">✓ Healthy</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Source Lead</span>
            <span class="value">${sourceLead ? `<a href="#" onclick="viewLeadDetail(${sourceLead.id}); return false;">#${sourceLead.id}</a>` : '<span class="empty">—</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Campaign</span>
            <span class="value">${val(opp.campaignName)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Position Type</span>
            <span class="value">${val(opp.positionType)}</span>
        </div>
    `;
}

/**
 * Render Timeline & Dates section
 */
function renderOppTimeline(opp) {
    const container = document.getElementById('oppTimelineContent');
    const formatDate = (d) => d ? new Date(d).toLocaleDateString() : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">iTAT Date</span>
            <span class="value">${formatDate(opp.iTATDate)}</span>
        </div>
        <div class="detail-item">
            <span class="label">iTAT Confidence Rating</span>
            <span class="value">${opp.iTATConfidenceRating || '<span class="empty">—</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Target TAT Date</span>
            <span class="value">${formatDate(opp.targetTATDate)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Hire Date</span>
            <span class="value">${formatDate(opp.hireDate)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Close Date</span>
            <span class="value">${formatDate(opp.closeDate)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Kit Received Date</span>
            <span class="value">${formatDate(opp.kitReceivedDate)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Offer Letter Sent</span>
            <span class="value">${opp.offerLetterSent ? '✓ Yes' : '<span class="empty">No</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Signed Offer Letter Received</span>
            <span class="value">${opp.signedOfferLetterReceived ? '✓ Yes' : '<span class="empty">No</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Committed to Join</span>
            <span class="value">${opp.committedToJoin ? '✓ Yes' : '<span class="empty">No</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">TA Waived</span>
            <span class="value">${opp.taWaived ? '✓ Yes' : '<span class="empty">No</span>'}</span>
        </div>
        <div class="detail-item">
            <span class="label">Attestation</span>
            <span class="value">${opp.attestation ? '✓ Yes' : '<span class="empty">No</span>'}</span>
        </div>
    `;
}

/**
 * Render financial details
 */
function renderOppFinancials(opp) {
    const container = document.getElementById('oppFinancialContent');
    const formatCurrency = (val) => val ? `$${(val / 1000000).toFixed(2)}M` : '<span class="empty">—</span>';
    const formatSmallCurrency = (val) => val ? `$${(val / 1000).toFixed(0)}K` : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">Unverified AUM</span>
            <span class="value currency">${formatCurrency(opp.unverifiedAUM)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Verified Eligible AUM</span>
            <span class="value currency">${formatCurrency(opp.verifiedEligibleAUM)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Approved Expected AUM</span>
            <span class="value currency">${formatCurrency(opp.approvedExpectedAUM)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Estimated GDC</span>
            <span class="value currency">${formatSmallCurrency(opp.estimatedGDC)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Approved GDC</span>
            <span class="value currency">${formatSmallCurrency(opp.approvedGDC)}</span>
        </div>
    `;
}

/**
 * Render Territory & Assignment section
 */
function renderOppTerritory(opp) {
    const container = document.getElementById('oppTerritoryContent');
    const val = (v) => v ? v : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">AR Territory</span>
            <span class="value">${val(opp.arTerritory)}</span>
        </div>
        <div class="detail-item">
            <span class="label">AR Division</span>
            <span class="value">${val(opp.arDivision)}</span>
        </div>
        <div class="detail-item">
            <span class="label">DISAR Pod</span>
            <span class="value">${val(opp.disarPod)}</span>
        </div>
        <div class="detail-item">
            <span class="label">ISAR Pod</span>
            <span class="value">${val(opp.isarPod)}</span>
        </div>
    `;
}

/**
 * Render Current Firm Information section
 */
function renderOppCurrentFirm(opp) {
    const container = document.getElementById('oppCurrentFirmContent');
    const val = (v) => v ? v : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">Current Firm</span>
            <span class="value">${val(opp.currentFirm)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Current Firm Type</span>
            <span class="value">${val(opp.currentFirmType)}</span>
        </div>
    `;
}

/**
 * Render Recruiting Intelligence section
 */
function renderOppIntelligence(opp) {
    const container = document.getElementById('oppIntelligenceContent');
    const val = (v) => v ? v : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">Starting Reason for Move</span>
            <span class="value">${val(opp.startingReasonForMove)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Reasons for Move Notes</span>
            ${opp.reasonsForMoveNotes ? `<div class="notes-value">${opp.reasonsForMoveNotes}</div>` : '<span class="value empty">—</span>'}
        </div>
        <div class="detail-item">
            <span class="label">Hurdles for Move</span>
            <span class="value">${val(opp.hurdlesForMove)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Hurdle Notes</span>
            ${opp.hurdleNotes ? `<div class="notes-value">${opp.hurdleNotes}</div>` : '<span class="value empty">—</span>'}
        </div>
        <div class="detail-item">
            <span class="label">Next Action Steps</span>
            ${opp.nextActionSteps ? `<div class="notes-value">${opp.nextActionSteps}</div>` : '<span class="value empty">—</span>'}
        </div>
    `;
}

/**
 * Render Lead Source Attribution section
 */
function renderOppLeadSource(opp) {
    const container = document.getElementById('oppLeadSourceContent');
    const val = (v) => v ? v : '<span class="empty">—</span>';

    container.innerHTML = `
        <div class="detail-item">
            <span class="label">Primary Lead Source</span>
            <span class="value">${val(opp.primaryLeadSource)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Primary Lead Source Type</span>
            <span class="value">${val(opp.primaryLeadSourceType)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Secondary Lead Source</span>
            <span class="value">${val(opp.secondaryLeadSource)}</span>
        </div>
        <div class="detail-item">
            <span class="label">Secondary Lead Source Type</span>
            <span class="value">${val(opp.secondaryLeadSourceType)}</span>
        </div>
    `;
}

/**
 * Render stage gate requirements checklist
 */
async function renderStageGate(opp) {
    const container = document.getElementById('stageGateContent');
    const statusBadge = document.getElementById('stageGateStatus');

    // If closed, show minimal info
    if (['Closed - Joined', 'Closed - Lost'].includes(opp.stageName)) {
        statusBadge.textContent = opp.stageName === 'Closed - Joined' ? 'Won' : 'Lost';
        statusBadge.className = `badge ${opp.stageName === 'Closed - Joined' ? 'badge-success' : 'badge-closed'}`;
        container.innerHTML = '<div class="stage-gate-list"><p style="color: var(--gray-500);">Opportunity is closed. No gate requirements.</p></div>';
        return;
    }

    // Get DD counts
    const ddCounts = await opportunityManager.getDueDiligenceCounts(opp.id);

    // Build checklist based on current stage and what's needed to advance
    const items = [];

    // Discovery exit requirements
    items.push({ label: 'Affiliation Model', done: !!opp.affiliationModel, required: true });
    items.push({ label: 'Affiliation Model Details', done: !!opp.affiliationModelDetails, required: true });
    items.push({ label: 'iTAT Date', done: !!opp.iTATDate, required: true });
    items.push({ label: 'iTAT Confidence Rating', done: !!opp.iTATConfidenceRating, required: true });

    // DD activities
    const ddComplete = (ddCounts.completedDDTasks + ddCounts.heldDDEvents) >= 2 || ddCounts.hovParticipants >= 1;
    items.push({
        label: '2+ Due Diligence Activities',
        hint: `${ddCounts.completedDDTasks} tasks, ${ddCounts.heldDDEvents} held events`,
        done: ddComplete,
        required: opp.stageName === '1 - Discovery'
    });

    // Solutioning exit
    if (opp.stageName !== '1 - Discovery') {
        items.push({ label: 'Approved Expected AUM', done: !!opp.approvedExpectedAUM || opp.taWaived, required: true });
        items.push({ label: 'Offer Letter Sent', done: !!opp.offerLetterSent || opp.taWaived, required: opp.recordType !== 'ISAR' });
        if (opp.recordType === 'DISAR') {
            items.push({ label: 'Kit Received Date', done: !!opp.kitReceivedDate, required: true });
        }
    }

    // Closing exit
    if (!['1 - Discovery', '2 - Solutioning'].includes(opp.stageName)) {
        if (opp.recordType === 'DISAR') {
            items.push({ label: 'Signed Offer Letter Received', done: !!opp.signedOfferLetterReceived, required: true });
            items.push({ label: 'Target TAT Date', done: !!opp.targetTATDate, required: true });
        }
        items.push({ label: 'Committed to Join', done: !!opp.committedToJoin, required: true });
    }

    // Determine status
    const allDone = items.filter(i => i.required).every(i => i.done);
    statusBadge.textContent = allDone ? 'Ready to Advance' : 'Requirements Pending';
    statusBadge.className = `badge ${allDone ? 'badge-success' : 'badge-info'}`;

    container.innerHTML = `
        <div class="stage-gate-list">
            ${items.map(item => `
                <div class="stage-gate-item">
                    <div class="stage-gate-icon ${item.done ? 'complete' : (item.required ? 'required' : 'incomplete')}">
                        ${item.done ? '✓' : (item.required ? '!' : '○')}
                    </div>
                    <div class="stage-gate-label">
                        <div class="title">${item.label}</div>
                        ${item.hint ? `<div class="hint">${item.hint}</div>` : ''}
                    </div>
                </div>
            `).join('')}
        </div>
    `;
}

/**
 * Render due diligence timeline
 */
async function renderDDTimeline(opp) {
    const container = document.getElementById('ddActivityTimeline');
    const timeline = await opportunityManager.getDueDiligenceTimeline(opp.id);
    const allActivities = [...timeline.tasks, ...timeline.events];

    if (allActivities.length === 0) {
        container.innerHTML = `
            <div class="dd-empty">
                <div class="dd-empty-icon">📋</div>
                <p>No due diligence activities yet.</p>
                <p style="font-size: 12px;">Add activities to meet stage gate requirements.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="dd-timeline">
            ${allActivities.map(a => {
                const isTask = a.activityType === 'Task';
                const statusClass = a.status === 'Completed' || a.meetingResult === 'Held' ? 'completed' : 'pending';
                const statusText = isTask
                    ? (a.status || 'Not Started')
                    : (a.meetingResult || 'Scheduled');
                return `
                    <div class="dd-timeline-item">
                        <div class="dd-timeline-icon ${isTask ? 'task' : 'event'}">${isTask ? '📋' : '📅'}</div>
                        <div class="dd-timeline-content">
                            <div class="dd-timeline-subject">${a.subject}</div>
                            <div class="dd-timeline-meta">
                                <span>${isTask ? 'Task' : 'Event'}</span>
                                ${a.dueDate ? `<span>Due: ${new Date(a.dueDate).toLocaleDateString()}</span>` : ''}
                                ${a.startDateTime ? `<span>${new Date(a.startDateTime).toLocaleString()}</span>` : ''}
                                <span class="dd-timeline-status ${statusClass}">${statusText}</span>
                            </div>
                        </div>
                        <div class="dd-timeline-actions">
                            ${isTask && a.status !== 'Completed' ? `<button class="btn-sm btn-primary" onclick="completeDDTask(${a.id})">Complete</button>` : ''}
                            ${!isTask && !a.meetingResult ? `<button class="btn-sm btn-secondary" onclick="recordEventResult(${a.id}, 'Held')">Mark Held</button>` : ''}
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

/**
 * Render group children for AR Group opportunities
 */
async function renderGroupChildren(group) {
    const container = document.getElementById('groupChildrenContent');
    const countBadge = document.getElementById('groupAdvisorCount');

    const children = await opportunityManager.getChildOpportunities(group.id);
    countBadge.textContent = `${children.length} Advisor${children.length !== 1 ? 's' : ''}`;

    if (children.length === 0) {
        container.innerHTML = '<div class="group-child-list"><p style="color: var(--gray-500);">No child opportunities.</p></div>';
        return;
    }

    container.innerHTML = `
        <div class="group-child-list">
            ${children.map(child => {
                const account = allProspects.find(p => p.id === child.account);
                const name = account ? `${account.firstName} ${account.lastName}` : child.name;
                return `
                    <div class="group-child-item ${child.primaryOpportunity ? 'primary' : ''}" onclick="viewOpportunityDetail(${child.id})">
                        <div>
                            <div class="name">${name} ${child.primaryOpportunity ? '(Lead Advisor)' : ''}</div>
                            <div class="info">${child.stageName}</div>
                        </div>
                        <span class="badge ${child.stageName.includes('Closed') ? (child.stageName === 'Closed - Joined' ? 'badge-success' : 'badge-closed') : 'badge-active'}">${child.stageName}</span>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

/**
 * Render linked loans section for opportunity
 */
async function renderOppLinkedLoans(opp) {
    const container = document.getElementById('oppLinkedLoansContent');
    const linkedLoans = await loanManager.getLoansForOpportunity(opp.id);

    // Filter to show only primary loans (not distros or backends)
    const primaryLoans = linkedLoans.filter(l => !l.isDistro && !l.isBackend);

    if (primaryLoans.length === 0) {
        container.innerHTML = `
            <div class="dd-empty" style="padding: 24px;">
                <div class="dd-empty-icon">🏦</div>
                <p style="margin: 0;">No loans linked to this opportunity</p>
            </div>
        `;
        return;
    }

    container.innerHTML = primaryLoans.map(loan => `
        <div class="child-loan-item" onclick="viewLoanDetail(${loan.id})">
            <div>
                <div class="child-loan-name">${loan.name}</div>
                <div class="child-loan-info">${loan.loanType} • ${loanManager.formatCurrency(loan.highestTAAmount || loan.fundingAmount)}</div>
            </div>
            <div class="child-loan-status">
                <span class="badge ${loanManager.getStatusBadgeClass(loan.status)}">${loan.status}</span>
            </div>
        </div>
    `).join('');
}

/**
 * Create loan from opportunity context
 */
async function createLoanFromOpportunity() {
    if (!currentOpportunityId) {
        toastManager.error('No opportunity selected');
        return;
    }

    const opp = await opportunityManager.getOpportunity(currentOpportunityId);

    // Pre-populate create loan modal
    showCreateLoanModal();

    // Set opportunity
    document.getElementById('loanOpportunityId').value = currentOpportunityId;

    // Set advisor based on opportunity account
    if (opp.account) {
        document.getElementById('loanAdvisorId').value = opp.account;
    }

    // Set loan type based on opportunity record type
    const typeMapping = {
        'AR': 'AR',
        'AR Group': 'ARGroup',
        'ISAR': 'ISARDISAR',
        'DISAR': 'ISARDISAR',
        'IS': 'IS'
    };
    if (typeMapping[opp.recordType]) {
        document.getElementById('loanType').value = typeMapping[opp.recordType];
        toggleLoanTypeFields();
    }

    // Set subtype
    const subtypeMapping = {
        'AR': 'AR',
        'AR Group': 'AR',
        'ISAR': 'ISAR',
        'DISAR': 'DISAR',
        'IS': 'IS'
    };
    if (subtypeMapping[opp.recordType]) {
        document.getElementById('loanSubtype').value = subtypeMapping[opp.recordType];
    }
}

/**
 * Render action buttons based on opportunity state
 */
function renderOppActions(opp) {
    const container = document.getElementById('oppActionsContent');
    const advanceBtn = document.getElementById('advanceStageBtn');
    const closeLostBtn = document.getElementById('closeLostBtn');

    // Hide actions for closed opportunities
    if (['Closed - Joined', 'Closed - Lost'].includes(opp.stageName)) {
        advanceBtn.style.display = 'none';
        closeLostBtn.style.display = 'none';
        return;
    }

    advanceBtn.style.display = 'block';
    closeLostBtn.style.display = 'block';

    // Update advance button text
    const currentIdx = OPP_STAGES.indexOf(opp.stageName);
    if (currentIdx < 3) {
        advanceBtn.textContent = `Advance to ${OPP_STAGES[currentIdx + 1]} →`;
    } else if (currentIdx === 3) {
        advanceBtn.textContent = 'Mark as Closed - Joined ✓';
    }
}

/**
 * Advance opportunity to next stage
 */
async function advanceOpportunityStage() {
    try {
        const opp = await opportunityManager.getOpportunity(currentOpportunityId);
        const currentIdx = OPP_STAGES.indexOf(opp.stageName);

        if (currentIdx >= 4) {
            toastManager.warning('Opportunity is already closed');
            return;
        }

        const nextStage = currentIdx === 3 ? 'Closed - Joined' : OPP_STAGES[currentIdx + 1];

        await opportunityManager.updateStage(currentOpportunityId, nextStage);
        await loadAllData();
        toastManager.success(`Stage advanced to ${nextStage}`);
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Stage gate failed: ' + e.message);
    }
}

/**
 * Show close lost modal
 */
function showCloseLostModal() {
    document.getElementById('closeLostReasons').value = '';
    document.getElementById('closeLostTo').value = '';
    document.getElementById('closeLostNotes').value = '';
    document.getElementById('closeLostModal').style.display = 'flex';
}

function closeCloseLostModal() {
    document.getElementById('closeLostModal').style.display = 'none';
}

/**
 * Confirm close lost
 */
async function confirmCloseLost() {
    try {
        const lossDetails = {
            reasons: document.getElementById('closeLostReasons').value,
            lostTo: document.getElementById('closeLostTo').value,
            notes: document.getElementById('closeLostNotes').value
        };

        await opportunityManager.updateStage(currentOpportunityId, 'Closed - Lost', { lossDetails });
        await loadAllData();
        closeCloseLostModal();
        toastManager.success('Opportunity marked as Closed - Lost');
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Failed to close opportunity: ' + e.message);
    }
}

// =====================================================================
// CREATE OPPORTUNITY
// =====================================================================

function showCreateOpportunityModal() {
    // Populate account select
    const accountSel = document.getElementById('newOppAccount');
    accountSel.innerHTML = allProspects.map(p =>
        `<option value="${p.id}">${p.firstName} ${p.lastName} (${p.firmName})</option>`
    ).join('');

    // Populate owner select
    const ownerSel = document.getElementById('newOppOwner');
    ownerSel.innerHTML = '<option value="">Unassigned</option>' +
        allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    document.getElementById('newOppRecordType').value = 'AR';
    document.getElementById('newOppAffiliation').value = '';
    document.getElementById('groupAdvisorSelection').style.display = 'none';

    document.getElementById('createOpportunityModal').style.display = 'flex';
}

function closeCreateOpportunityModal() {
    document.getElementById('createOpportunityModal').style.display = 'none';
}

function onNewOppTypeChange() {
    const type = document.getElementById('newOppRecordType').value;
    const groupSection = document.getElementById('groupAdvisorSelection');

    if (type === 'AR Group') {
        groupSection.style.display = 'block';
        // Populate checkboxes
        const container = document.getElementById('groupAdvisorCheckboxes');
        const primaryId = parseInt(document.getElementById('newOppAccount').value);
        container.innerHTML = allProspects
            .filter(p => p.id !== primaryId)
            .map(p => `
                <label style="display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--gray-100);">
                    <input type="checkbox" value="${p.id}" class="group-advisor-cb">
                    <span>${p.firstName} ${p.lastName} <small style="color: var(--gray-500);">${p.firmName}</small></span>
                </label>
            `).join('');
    } else {
        groupSection.style.display = 'none';
    }
}

async function createNewOpportunity() {
    try {
        const recordType = document.getElementById('newOppRecordType').value;
        const accountId = parseInt(document.getElementById('newOppAccount').value);
        const ownerVal = document.getElementById('newOppOwner').value;
        const ownerId = ownerVal ? parseInt(ownerVal) : null;
        const affiliationModel = document.getElementById('newOppAffiliation').value || null;

        if (recordType === 'AR Group') {
            // Get selected secondary advisors
            const checkboxes = document.querySelectorAll('.group-advisor-cb:checked');
            const secondaryIds = Array.from(checkboxes).map(cb => parseInt(cb.value));

            const result = await opportunityManager.createGroupOpportunity({
                primaryAdvisorId: accountId,
                secondaryAdvisorIds: secondaryIds,
                groupStage: '1 - Discovery',
                ownerId: ownerId
            });

            await loadAllData();
            closeCreateOpportunityModal();
            toastManager.success(`Created group with ${result.children.length} advisors. ${result.skipped.length} skipped.`);
            viewOpportunityDetail(result.group.id);
        } else {
            const opp = await opportunityManager.createOpportunity({
                recordType,
                accountId,
                ownerId,
                affiliationModel
            });

            await loadAllData();
            closeCreateOpportunityModal();
            toastManager.success('Opportunity created successfully');
            viewOpportunityDetail(opp.id);
        }
    } catch (e) {
        toastManager.error('Failed to create opportunity: ' + e.message);
    }
}

// =====================================================================
// DUE DILIGENCE ACTIVITIES
// =====================================================================

function showCreateDDActivityModal() {
    document.getElementById('ddActivityType').value = 'Task';
    document.getElementById('ddActivitySubject').value = 'Advisor Solutions';
    document.getElementById('ddActivityDescription').value = '';
    document.getElementById('ddActivityDueDate').value = '';
    document.getElementById('ddTaskFields').style.display = 'block';
    document.getElementById('ddEventFields').style.display = 'none';
    document.getElementById('ddActivityModal').style.display = 'flex';
}

function closeDDActivityModal() {
    document.getElementById('ddActivityModal').style.display = 'none';
}

function onDDActivityTypeChange() {
    const type = document.getElementById('ddActivityType').value;
    document.getElementById('ddTaskFields').style.display = type === 'Task' ? 'block' : 'none';
    document.getElementById('ddEventFields').style.display = type === 'Event' ? 'block' : 'none';
}

async function createDDActivity() {
    try {
        const type = document.getElementById('ddActivityType').value;
        const subject = document.getElementById('ddActivitySubject').value;
        const description = document.getElementById('ddActivityDescription').value;

        const activityData = {
            type,
            subject,
            description: description || null
        };

        if (type === 'Task') {
            activityData.dueDate = document.getElementById('ddActivityDueDate').value || null;
        } else {
            activityData.startDateTime = document.getElementById('ddActivityStartTime').value || null;
            activityData.meetingFormat = document.getElementById('ddActivityFormat').value;
            activityData.location = document.getElementById('ddActivityLocation').value || null;
        }

        await opportunityManager.createDueDiligenceActivity(currentOpportunityId, activityData);
        closeDDActivityModal();
        toastManager.success(`Due diligence ${type.toLowerCase()} created`);
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Failed to create activity: ' + e.message);
    }
}

async function completeDDTask(taskId) {
    try {
        await opportunityManager.completeDueDiligenceTask(taskId);
        toastManager.success('Task completed');
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Failed to complete task: ' + e.message);
    }
}

async function recordEventResult(eventId, result) {
    try {
        await opportunityManager.recordEventResult(eventId, result);
        toastManager.success('Event marked as ' + result);
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Failed to update event: ' + e.message);
    }
}

// =====================================================================
// EDIT OPPORTUNITY FIELDS
// =====================================================================

async function editOpportunityFields() {
    const opp = await opportunityManager.getOpportunity(currentOpportunityId);
    if (!opp) return;

    // Update modal subtitle
    const subtitle = document.getElementById('editOppModalSubtitle');
    if (subtitle) subtitle.textContent = `Editing ${opp.name}`;

    // Discovery Information
    document.getElementById('editOppAffiliation').value = opp.affiliationModel || '';
    document.getElementById('editOppAffiliationDetails').value = opp.affiliationModelDetails || '';
    document.getElementById('editOppiTATDate').value = opp.iTATDate || '';
    document.getElementById('editOppiTATConfidence').value = opp.iTATConfidenceRating || '';

    // Timeline & Dates
    document.getElementById('editOppTargetTAT').value = opp.targetTATDate || '';
    document.getElementById('editOppHireDate').value = opp.hireDate || '';
    document.getElementById('editOppCloseDate').value = opp.closeDate ? (typeof opp.closeDate === 'string' ? opp.closeDate.split('T')[0] : '') : '';

    // Financial Information
    document.getElementById('editOppUnverifiedAUM').value = opp.unverifiedAUM || '';
    document.getElementById('editOppVerifiedAUM').value = opp.verifiedEligibleAUM || '';
    document.getElementById('editOppApprovedAUM').value = opp.approvedExpectedAUM || '';
    document.getElementById('editOppEstimatedGDC').value = opp.estimatedGDC || '';
    document.getElementById('editOppApprovedGDC').value = opp.approvedGDC || '';
    document.getElementById('editOppKitReceived').value = opp.kitReceivedDate || '';

    // Stage Gate Requirements
    document.getElementById('editOppOfferSent').checked = !!opp.offerLetterSent;
    document.getElementById('editOppSignedOffer').checked = !!opp.signedOfferLetterReceived;
    document.getElementById('editOppCommitted').checked = !!opp.committedToJoin;
    document.getElementById('editOppTAWaived').checked = !!opp.taWaived;
    document.getElementById('editOppAttestation').value = opp.attestation || '';
    document.getElementById('editOppPositionType').value = opp.positionType || '';

    // Territory & Assignment
    document.getElementById('editOppARTerritory').value = opp.arTerritory || '';
    document.getElementById('editOppARDivision').value = opp.arDivision || '';
    document.getElementById('editOppDISARPod').value = opp.disarPod || '';
    document.getElementById('editOppISARPod').value = opp.isarPod || '';

    // Current Firm Information
    document.getElementById('editOppCurrentFirm').value = opp.currentFirm || '';
    document.getElementById('editOppCurrentFirmType').value = opp.currentFirmType || '';

    // Recruiting Intelligence
    document.getElementById('editOppStartingReason').value = opp.startingReasonForMove || '';
    document.getElementById('editOppReasonsNotes').value = opp.reasonsForMoveNotes || '';
    document.getElementById('editOppHurdles').value = opp.hurdlesForMove || '';
    document.getElementById('editOppHurdleNotes').value = opp.hurdleNotes || '';
    document.getElementById('editOppNextSteps').value = opp.nextActionSteps || '';

    // Lead Source Attribution
    document.getElementById('editOppPrimarySource').value = opp.primaryLeadSource || '';
    document.getElementById('editOppPrimarySourceType').value = opp.primaryLeadSourceType || '';
    document.getElementById('editOppSecondarySource').value = opp.secondaryLeadSource || '';
    document.getElementById('editOppSecondarySourceType').value = opp.secondaryLeadSourceType || '';

    document.getElementById('editOpportunityModal').style.display = 'flex';
}

function closeEditOpportunityModal() {
    document.getElementById('editOpportunityModal').style.display = 'none';
}

async function saveOpportunityEdits() {
    try {
        const updates = {
            // Discovery Information
            affiliationModel: document.getElementById('editOppAffiliation').value || null,
            affiliationModelDetails: document.getElementById('editOppAffiliationDetails').value || null,
            iTATDate: document.getElementById('editOppiTATDate').value || null,
            iTATConfidenceRating: document.getElementById('editOppiTATConfidence').value || null,

            // Timeline & Dates
            targetTATDate: document.getElementById('editOppTargetTAT').value || null,
            hireDate: document.getElementById('editOppHireDate').value || null,
            closeDate: document.getElementById('editOppCloseDate').value || null,

            // Financial Information
            unverifiedAUM: parseFloat(document.getElementById('editOppUnverifiedAUM').value) || null,
            verifiedEligibleAUM: parseFloat(document.getElementById('editOppVerifiedAUM').value) || null,
            approvedExpectedAUM: parseFloat(document.getElementById('editOppApprovedAUM').value) || null,
            estimatedGDC: parseFloat(document.getElementById('editOppEstimatedGDC').value) || null,
            approvedGDC: parseFloat(document.getElementById('editOppApprovedGDC').value) || null,
            kitReceivedDate: document.getElementById('editOppKitReceived').value || null,

            // Stage Gate Requirements
            offerLetterSent: document.getElementById('editOppOfferSent').checked,
            signedOfferLetterReceived: document.getElementById('editOppSignedOffer').checked,
            committedToJoin: document.getElementById('editOppCommitted').checked,
            taWaived: document.getElementById('editOppTAWaived').checked,
            attestation: document.getElementById('editOppAttestation').value || null,
            positionType: document.getElementById('editOppPositionType').value || null,

            // Territory & Assignment
            arTerritory: document.getElementById('editOppARTerritory').value || null,
            arDivision: document.getElementById('editOppARDivision').value || null,
            disarPod: document.getElementById('editOppDISARPod').value || null,
            isarPod: document.getElementById('editOppISARPod').value || null,

            // Current Firm Information
            currentFirm: document.getElementById('editOppCurrentFirm').value || null,
            currentFirmType: document.getElementById('editOppCurrentFirmType').value || null,

            // Recruiting Intelligence
            startingReasonForMove: document.getElementById('editOppStartingReason').value || null,
            reasonsForMoveNotes: document.getElementById('editOppReasonsNotes').value || null,
            hurdlesForMove: document.getElementById('editOppHurdles').value || null,
            hurdleNotes: document.getElementById('editOppHurdleNotes').value || null,
            nextActionSteps: document.getElementById('editOppNextSteps').value || null,

            // Lead Source Attribution
            primaryLeadSource: document.getElementById('editOppPrimarySource').value || null,
            primaryLeadSourceType: document.getElementById('editOppPrimarySourceType').value || null,
            secondaryLeadSource: document.getElementById('editOppSecondarySource').value || null,
            secondaryLeadSourceType: document.getElementById('editOppSecondarySourceType').value || null
        };

        await opportunityManager.updateOpportunity(currentOpportunityId, updates);
        await loadAllData();
        closeEditOpportunityModal();
        toastManager.success('Opportunity updated');
        await viewOpportunityDetail(currentOpportunityId);
    } catch (e) {
        toastManager.error('Failed to save: ' + e.message);
    }
}

// =====================================================================
// GROUP RECRUITING EVENTS (Blueprint §14)
// =====================================================================

let geSelectedPersonIds = new Set();

function showGroupEvent() {
    geSelectedPersonIds = new Set();

    // Populate campaign + owner selects
    const campSel = document.getElementById('geCampaign');
    campSel.innerHTML = allCampaigns.map(c => `<option value="${c.id}">${c.name} (${c.recordType})</option>`).join('')
        || '<option value="">No campaigns — create one first</option>';
    const ownerSel = document.getElementById('geOwner');
    ownerSel.innerHTML = '<option value="">Unassigned</option>' + allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    document.getElementById('geEventSubject').value = '';
    document.getElementById('geTaskSubject').value = 'Post-event follow-up';
    document.getElementById('geEndDate').value = new Date().toISOString().slice(0, 10);
    document.getElementById('geAttendeeSearch').value = '';

    renderGroupEventAttendees();
    showView('groupEventView', true);
}

function renderGroupEventAttendees() {
    const el = document.getElementById('geAttendeeList');
    const search = (document.getElementById('geAttendeeSearch')?.value || '').toLowerCase();

    const people = allProspects.filter(p => {
        if (!search) return true;
        return `${p.firstName} ${p.lastName} ${p.firmName} ${p.crd}`.toLowerCase().includes(search);
    }).slice(0, 100);

    el.innerHTML = people.map(p => `
        <label style="display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--gray-100);">
            <input type="checkbox" value="${p.id}" ${geSelectedPersonIds.has(p.id) ? 'checked' : ''} onchange="toggleGroupEventAttendee(${p.id}, this.checked)">
            <span><strong>${p.firstName} ${p.lastName}</strong> <small style="color: var(--gray-500);">${p.firmName} · ${p.crd}</small></span>
        </label>
    `).join('') || '<p style="color: var(--gray-500);">No matching prospects.</p>';

    updateGroupEventCount();
}

function toggleGroupEventAttendee(personId, checked) {
    if (checked) geSelectedPersonIds.add(personId);
    else geSelectedPersonIds.delete(personId);
    updateGroupEventCount();
}

function updateGroupEventCount() {
    const el = document.getElementById('geSelectedCount');
    if (el) el.textContent = `${geSelectedPersonIds.size} selected`;
}

async function createGroupEventLeads() {
    const campaignId = parseInt(document.getElementById('geCampaign').value);
    if (!campaignId) { toastManager.warning('Select a campaign'); return; }
    if (geSelectedPersonIds.size === 0) { toastManager.warning('Select at least one attendee'); return; }

    const ownerVal = document.getElementById('geOwner').value;
    const eventData = {
        campaignId,
        eventSubject: document.getElementById('geEventSubject').value.trim() || 'Recruiting Event',
        taskSubject: document.getElementById('geTaskSubject').value.trim() || 'Post-event follow-up',
        ownerId: ownerVal ? parseInt(ownerVal) : null,
        endDate: document.getElementById('geEndDate').value || null,
        personIds: Array.from(geSelectedPersonIds)
    };

    try {
        const result = await campaignManager.createLeadsFromGroupEvent(eventData);
        await loadAllData();
        toastManager.success(
            `Created ${result.created} lead(s) + follow-up task(s)` + (result.failed ? `, ${result.failed} failed` : ''),
            'Group Event'
        );
        geSelectedPersonIds = new Set();
        showView('leads', true);
    } catch (e) {
        toastManager.error('Failed to create group-event leads: ' + e.message);
    }
}

// ==================== LOAN MANAGEMENT FUNCTIONS ====================

/**
 * Render loan pipeline kanban view
 */
function renderLoanPipeline() {
    const container = document.getElementById('loanPipeline');
    const filter = document.getElementById('loanPipelineFilter')?.value || 'all';

    // Filter loans (exclude distros and backends from main pipeline)
    let loans = allLoans.filter(l => !l.isDistro && !l.isBackend);
    if (filter !== 'all') {
        loans = loans.filter(l => l.loanType === filter);
    }

    // Define pipeline stages
    const stages = [
        { status: 'Initiated', label: 'Initiated', color: 'var(--gray-400)' },
        { status: 'Underwriting', label: 'Underwriting', color: 'var(--info)' },
        { status: 'Approved', label: 'Approved', color: 'var(--success)' },
        { status: 'Offer Extended', label: 'Offer Extended', color: 'var(--warning)' },
        { status: 'Accepted', label: 'Accepted', color: 'var(--success)' },
        { status: 'Funded', label: 'Funded', color: 'var(--primary)' }
    ];

    container.innerHTML = stages.map(stage => {
        const stageLoans = loans.filter(l => l.status === stage.status);
        const stageTotal = stageLoans.reduce((sum, l) => sum + (l.highestTAAmount || 0), 0);

        return `
            <div class="opp-pipeline-col">
                <div class="opp-pipeline-header">
                    <div class="opp-pipeline-status">
                        <span class="status-dot" style="background: ${stage.color};"></span>
                        ${stage.label}
                    </div>
                    <div class="opp-pipeline-count">${stageLoans.length}</div>
                </div>
                <div class="opp-pipeline-total">${loanManager.formatCurrency(stageTotal)}</div>
                <div class="opp-pipeline-cards">
                    ${stageLoans.map(loan => {
                        const advisor = allProspects.find(p => p.id === loan.advisorId);
                        return `
                            <div class="loan-card" onclick="viewLoanDetail(${loan.id})">
                                <div class="loan-card-header">
                                    <span class="loan-card-name">${loan.name}</span>
                                    <span class="loan-card-type">${loan.loanSubtype}</span>
                                </div>
                                <div class="loan-card-advisor">${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'No advisor'}</div>
                                <div class="loan-card-amount">${loanManager.formatCurrency(loan.highestTAAmount)}</div>
                            </div>
                        `;
                    }).join('')}
                    ${stageLoans.length === 0 ? '<div class="opp-pipeline-empty">No loans</div>' : ''}
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Render loan table
 */
function renderLoanTable() {
    const container = document.getElementById('loanTable');

    // Filter loans (exclude distros and backends from main table)
    let loans = allLoans.filter(l => !l.isDistro && !l.isBackend);

    if (loans.length === 0) {
        container.innerHTML = `
            <div class="loan-empty-state">
                <div class="empty-icon">🏦</div>
                <h4>No Loans Yet</h4>
                <p>Create your first loan to get started tracking transitional assistance.</p>
                <button class="btn-primary" onclick="showCreateLoanModal()">+ Create Loan</button>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <table class="loan-table">
            <thead>
                <tr>
                    <th>Loan Name</th>
                    <th>Type</th>
                    <th>Advisor</th>
                    <th>Status</th>
                    <th>Highest TA</th>
                    <th>Owner</th>
                    <th>Created</th>
                </tr>
            </thead>
            <tbody>
                ${loans.map(loan => {
                    const advisor = allProspects.find(p => p.id === loan.advisorId);
                    const owner = allUsers.find(u => u.id === loan.ownerId);
                    return `
                        <tr onclick="viewLoanDetail(${loan.id})">
                            <td class="loan-name">${loan.name}</td>
                            <td><span class="badge badge-${loan.loanSubtype?.toLowerCase() || 'ar'}">${loan.loanType}</span></td>
                            <td>${advisor ? `${advisor.firstName} ${advisor.lastName}` : '-'}</td>
                            <td><span class="badge ${loanManager.getStatusBadgeClass(loan.status)}">${loan.status}</span></td>
                            <td class="loan-amount">${loanManager.formatCurrency(loan.highestTAAmount)}</td>
                            <td>${owner ? owner.name : '-'}</td>
                            <td>${loan.createdDate ? new Date(loan.createdDate).toLocaleDateString() : '-'}</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Filter loan table
 */
function filterLoanTable() {
    const searchTerm = document.getElementById('loanSearchInput')?.value?.toLowerCase() || '';
    const statusFilter = document.getElementById('loanStatusFilter')?.value || 'all';

    const rows = document.querySelectorAll('#loanTable tbody tr');
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        const statusCell = row.querySelector('td:nth-child(4)')?.textContent || '';
        const matchesSearch = text.includes(searchTerm);
        const matchesStatus = statusFilter === 'all' || statusCell === statusFilter;
        row.style.display = matchesSearch && matchesStatus ? '' : 'none';
    });
}

/**
 * View loan detail page
 */
async function viewLoanDetail(loanId) {
    currentLoanId = loanId;
    const loan = await loanManager.getLoan(loanId);
    if (!loan) {
        toastManager.error('Loan not found');
        return;
    }

    // Update title
    document.getElementById('loanDetailTitle').textContent = loan.name;
    document.getElementById('loanDetailSubtitle').textContent = `${loan.loanType} - ${loan.status}`;

    // Render stage strip
    renderLoanStageStrip(loan);

    // Render details section
    renderLoanDetailsSection(loan);

    // Render financial section
    renderLoanFinancialSection(loan);

    // Render relationships section
    renderLoanRelationshipsSection(loan);

    // Render offers section
    const offers = await loanManager.getOffersForLoan(loanId);
    renderLoanOffersSection(loan, offers);

    // Render borrowers section (for group loans)
    if (loan.loanType === 'ARGroup') {
        document.getElementById('borrowersSection').style.display = 'block';
        const borrowers = await loanManager.getBorrowersForLoan(loanId);
        renderLoanBorrowersSection(loan, borrowers);

        // Render distro loans
        const distros = await loanManager.getChildLoans(loanId);
        const distroLoans = distros.filter(l => l.isDistro);
        if (distroLoans.length > 0) {
            document.getElementById('distroLoansSection').style.display = 'block';
            renderDistroLoansSection(distroLoans);
        } else {
            document.getElementById('distroLoansSection').style.display = 'none';
        }
    } else {
        document.getElementById('borrowersSection').style.display = 'none';
        document.getElementById('distroLoansSection').style.display = 'none';
    }

    // Render backend loans section
    const childLoans = await loanManager.getChildLoans(loanId);
    const backends = childLoans.filter(l => l.isBackend);
    if (backends.length > 0) {
        document.getElementById('backendLoansSection').style.display = 'block';
        renderBackendLoansSection(backends);
    } else {
        document.getElementById('backendLoansSection').style.display = 'none';
    }

    // Render actions section
    renderLoanActionsSection(loan, offers);

    // Render funding section (for loans in funding phase)
    renderLoanFundingSection(loan);

    // Show detail view
    showView('loanDetail');
}

/**
 * Render loan stage strip
 */
function renderLoanStageStrip(loan) {
    const container = document.getElementById('loanStageStrip');

    // Check if loan is in funding phase
    const fundingStatuses = [
        'Accepted', 'Agreement Submitted for Approval', 'Document Approval Rejected',
        'Documentation Sent', 'Documentation Signed', 'Funding Review',
        'Amendment Needed', 'Decline to Sign', 'Documentation Expired',
        'Funded', 'Processed - No Upfront'
    ];
    const isInFundingPhase = fundingStatuses.includes(loan.status);
    const terminalStatuses = ['Expired', 'Declined', 'Withdrawn'];
    const isTerminal = terminalStatuses.includes(loan.status);

    // Use different stage strip for funding phase
    if (isInFundingPhase) {
        const fundingStages = ['Accepted', 'Agreement', 'Sent', 'Signed', 'Funded'];
        const fundingStatusMap = {
            'Accepted': 0,
            'Agreement Submitted for Approval': 1,
            'Document Approval Rejected': 1,
            'Documentation Sent': 2,
            'Documentation Signed': 3,
            'Funding Review': 3,
            'Amendment Needed': 2,
            'Decline to Sign': 2,
            'Documentation Expired': 2,
            'Funded': 4,
            'Processed - No Upfront': 4
        };
        const errorStatuses = ['Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'];
        const isError = errorStatuses.includes(loan.status);
        const currentIdx = fundingStatusMap[loan.status] ?? 0;

        container.innerHTML = fundingStages.map((stage, index) => {
            let className = 'opp-stage-item';
            if (index < currentIdx) {
                className += ' completed';
            } else if (index === currentIdx) {
                className += isError ? ' closed-lost active' : ' active';
            }
            return `<div class="${className}">${stage}</div>`;
        }).join('');

        // Add error status indicator
        if (isError) {
            container.innerHTML += `<div class="opp-stage-item closed-lost">${loan.status}</div>`;
        } else if (loan.status === 'Processed - No Upfront') {
            // Replace last step with actual status
            container.innerHTML = container.innerHTML.replace('>Funded<', '>No Upfront<');
        }
    } else {
        // Underwriting phase stages
        const stages = ['Initiated', 'Underwriting', 'Approved', 'Offer Extended', 'Accepted', 'Funded'];
        const currentIndex = stages.indexOf(loan.status);

        container.innerHTML = stages.map((stage, index) => {
            let className = 'opp-stage-item';
            if (isTerminal) {
                className += ' closed-lost';
            } else if (index < currentIndex) {
                className += ' completed';
            } else if (index === currentIndex) {
                className += ' active';
            }
            return `<div class="${className}">${stage}</div>`;
        }).join('');

        if (isTerminal) {
            container.innerHTML += `<div class="opp-stage-item closed-lost active">${loan.status}</div>`;
        }
    }
}

/**
 * Render loan details section
 */
function renderLoanDetailsSection(loan) {
    const container = document.getElementById('loanDetailsContent');
    container.innerHTML = `
        <div class="detail-item">
            <label>Loan Name</label>
            <span>${loan.name}</span>
        </div>
        <div class="detail-item">
            <label>Loan Type</label>
            <span>${loan.loanType}</span>
        </div>
        <div class="detail-item">
            <label>Loan Subtype</label>
            <span>${loan.loanSubtype}</span>
        </div>
        <div class="detail-item">
            <label>Status</label>
            <span class="badge ${loanManager.getStatusBadgeClass(loan.status)}">${loan.status}</span>
        </div>
        <div class="detail-item">
            <label>Loan Purpose</label>
            <span>${loan.loanPurpose || 'TA'}</span>
        </div>
        <div class="detail-item">
            <label>Expiration Logic</label>
            <span>${loan.expirationLogic || 'Auto'}</span>
        </div>
        ${loan.loanType === 'ARGroup' ? `
            <div class="detail-item">
                <label>Number of Advisors</label>
                <span>${loan.noOfAdvisors || 0}</span>
            </div>
            <div class="detail-item">
                <label>Group Break Out Method</label>
                <span>${loan.groupBreakOutMethod || '-'}</span>
            </div>
        ` : ''}
    `;
}

/**
 * Render loan financial section
 */
function renderLoanFinancialSection(loan) {
    const container = document.getElementById('loanFinancialContent');
    container.innerHTML = `
        <div class="detail-item">
            <label>Highest TA Amount</label>
            <span style="font-weight: 600; color: var(--success);">${loanManager.formatCurrency(loan.highestTAAmount)}</span>
        </div>
        <div class="detail-item">
            <label>Funding Amount</label>
            <span>${loanManager.formatCurrency(loan.fundingAmount)}</span>
        </div>
        <div class="detail-item">
            <label>Term (Years)</label>
            <span>${loan.termYears || 9}</span>
        </div>
        <div class="detail-item">
            <label>Interest Rate</label>
            <span>${loan.interestRate ? loan.interestRate + '%' : '-'}</span>
        </div>
        ${loan.offerExtendedDate ? `
            <div class="detail-item">
                <label>Offer Extended Date</label>
                <span>${new Date(loan.offerExtendedDate).toLocaleDateString()}</span>
            </div>
        ` : ''}
        ${loan.offerExpirationDate ? `
            <div class="detail-item">
                <label>Offer Expiration Date</label>
                <span>${new Date(loan.offerExpirationDate).toLocaleDateString()}</span>
            </div>
        ` : ''}
        ${loan.acceptedDate ? `
            <div class="detail-item">
                <label>Accepted Date</label>
                <span>${new Date(loan.acceptedDate).toLocaleDateString()}</span>
            </div>
        ` : ''}
    `;
}

/**
 * Render loan relationships section
 */
function renderLoanRelationshipsSection(loan) {
    const container = document.getElementById('loanRelationshipsContent');
    const advisor = allProspects.find(p => p.id === loan.advisorId);
    const opportunity = allOpportunities.find(o => o.id === loan.opportunityId);
    const owner = allUsers.find(u => u.id === loan.ownerId);

    container.innerHTML = `
        <div class="detail-item">
            <label>Advisor</label>
            <span>${advisor ? `<a href="#" onclick="viewProspect(${advisor.id}); return false;">${advisor.firstName} ${advisor.lastName}</a>` : '-'}</span>
        </div>
        <div class="detail-item">
            <label>Opportunity</label>
            <span>${opportunity ? `<a href="#" onclick="viewOpportunityDetail(${opportunity.id}); return false;">${opportunity.name}</a>` : '-'}</span>
        </div>
        <div class="detail-item">
            <label>Owner</label>
            <span>${owner ? owner.name : '-'}</span>
        </div>
        <div class="detail-item">
            <label>Created</label>
            <span>${loan.createdDate ? new Date(loan.createdDate).toLocaleString() : '-'}</span>
        </div>
        <div class="detail-item">
            <label>Last Modified</label>
            <span>${loan.lastModifiedDate ? new Date(loan.lastModifiedDate).toLocaleString() : '-'}</span>
        </div>
    `;
}

/**
 * Render loan offers section
 */
function renderLoanOffersSection(loan, offers) {
    const container = document.getElementById('loanOffersContent');

    if (offers.length === 0) {
        container.innerHTML = `
            <div class="dd-empty">
                <div class="dd-empty-icon">📋</div>
                <p>No offers yet</p>
                <button class="btn-sm btn-primary" onclick="showCreateOfferModal()">+ Create First Offer</button>
            </div>
        `;
        return;
    }

    container.innerHTML = offers.map(offer => {
        const isExtended = offer.status === 'Offer Extended';
        const isAccepted = offer.status === 'Accepted';

        return `
            <div class="offer-card ${isExtended ? 'extended' : ''} ${isAccepted ? 'accepted' : ''}">
                <div class="offer-card-header">
                    <span class="offer-card-name">${offer.name}</span>
                    <span class="badge ${loanManager.getStatusBadgeClass(offer.status)}">${offer.status}</span>
                </div>
                <div class="offer-card-body">
                    <div class="offer-card-field">
                        <label>Type</label>
                        <span>${offer.offerType}</span>
                    </div>
                    <div class="offer-card-field">
                        <label>Approved Amount</label>
                        <span>${loanManager.formatCurrency(offer.approvedAmount)}</span>
                    </div>
                    <div class="offer-card-field">
                        <label>Term</label>
                        <span>${offer.loanTerm} years</span>
                    </div>
                    <div class="offer-card-field">
                        <label>Interest Rate</label>
                        <span>${offer.interestRate ? offer.interestRate + '%' : '-'}</span>
                    </div>
                    ${offer.lookbackPeriods > 0 ? `
                        <div class="offer-card-field">
                            <label>Lookback Periods</label>
                            <span>${offer.lookbackPeriods}</span>
                        </div>
                    ` : ''}
                    ${offer.acceptedAmount ? `
                        <div class="offer-card-field">
                            <label>Accepted Amount</label>
                            <span style="color: var(--success); font-weight: 600;">${loanManager.formatCurrency(offer.acceptedAmount)}</span>
                        </div>
                    ` : ''}
                </div>
                ${offer.status === 'Approved' || offer.status === 'Offer Extended' ? `
                    <div class="offer-card-actions">
                        ${offer.status === 'Approved' ? `
                            <button class="btn-sm btn-primary" onclick="extendOffer(${offer.id})">📤 Extend Offer</button>
                        ` : ''}
                        ${offer.status === 'Offer Extended' ? `
                            <button class="btn-sm btn-primary" onclick="showAcceptOfferModal(${offer.id})">✅ Accept</button>
                            <button class="btn-sm btn-secondary" onclick="declineOffer(${offer.id})">❌ Decline</button>
                        ` : ''}
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

/**
 * Render loan borrowers section
 */
function renderLoanBorrowersSection(loan, borrowers) {
    const container = document.getElementById('borrowersContent');

    if (borrowers.length === 0) {
        container.innerHTML = `
            <div class="dd-empty">
                <div class="dd-empty-icon">👥</div>
                <p>No borrowers added yet</p>
            </div>
        `;
        return;
    }

    container.innerHTML = borrowers.map(borrower => {
        const advisor = allProspects.find(p => p.id === borrower.advisorId);
        return `
            <div class="borrower-row">
                <div class="borrower-info">
                    <div class="borrower-name">${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'Unknown'}</div>
                    <div class="borrower-firm">${borrower.priorFirm || '-'} (${borrower.priorFirmType || '-'})</div>
                </div>
                <div class="borrower-splits">
                    <div class="borrower-split">
                        <div class="borrower-split-label">AUM Split</div>
                        <div class="borrower-split-value">${borrower.splitOfTotalAUM || 0}%</div>
                    </div>
                    <div class="borrower-split">
                        <div class="borrower-split-label">GDC Split</div>
                        <div class="borrower-split-value">${borrower.splitOfTotalGDC || 0}%</div>
                    </div>
                </div>
                <div class="borrower-actions">
                    <button class="btn-sm btn-secondary" onclick="deleteBorrower(${borrower.id})">🗑️</button>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Render backend loans section
 */
function renderBackendLoansSection(backends) {
    const container = document.getElementById('backendLoansContent');

    container.innerHTML = backends.map(backend => `
        <div class="child-loan-item" onclick="viewLoanDetail(${backend.id})">
            <div>
                <div class="child-loan-name">${backend.name}</div>
                <div class="child-loan-info">Backend #${backend.backendNumber} - ${backend.backendDate ? new Date(backend.backendDate).toLocaleDateString() : '-'}</div>
            </div>
            <div class="child-loan-status">
                <span class="badge ${loanManager.getStatusBadgeClass(backend.status)}">${backend.status}</span>
            </div>
        </div>
    `).join('');
}

/**
 * Render distro loans section
 */
function renderDistroLoansSection(distros) {
    const container = document.getElementById('distroLoansContent');

    container.innerHTML = distros.map(distro => {
        const advisor = allProspects.find(p => p.id === distro.advisorId);
        return `
            <div class="child-loan-item" onclick="viewLoanDetail(${distro.id})">
                <div>
                    <div class="child-loan-name">${distro.name}</div>
                    <div class="child-loan-info">${advisor ? `${advisor.firstName} ${advisor.lastName}` : '-'} - ${loanManager.formatCurrency(distro.fundingAmount)}</div>
                </div>
                <div class="child-loan-status">
                    <span class="badge ${loanManager.getStatusBadgeClass(distro.status)}">${distro.status}</span>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Render loan actions section
 */
function renderLoanActionsSection(loan, offers) {
    const container = document.getElementById('loanActionsContent');
    const hasApprovedOffer = offers.some(o => o.status === 'Approved');
    const hasExtendedOffer = offers.some(o => o.status === 'Offer Extended');

    let actions = [];

    // Status-based actions
    if (loan.status === 'Initiated') {
        actions.push(`<button class="btn-modern btn-primary" onclick="advanceLoanStatus(${loan.id}, 'Submitted To Underwriting')">📤 Submit to Underwriting</button>`);
    }
    if (loan.status === 'Submitted To Underwriting') {
        actions.push(`<button class="btn-modern btn-primary" onclick="advanceLoanStatus(${loan.id}, 'Underwriting')">📋 Move to Underwriting</button>`);
    }
    if (loan.status === 'Underwriting') {
        actions.push(`<button class="btn-modern btn-primary" onclick="advanceLoanStatus(${loan.id}, 'Submitted For Approval')">📝 Submit for Approval</button>`);
    }
    if (loan.status === 'Submitted For Approval') {
        actions.push(`<button class="btn-modern btn-success" onclick="advanceLoanStatus(${loan.id}, 'Approved')">✅ Approve Loan</button>`);
    }
    if (loan.status === 'Approved' && hasApprovedOffer) {
        actions.push(`<button class="btn-modern btn-primary" onclick="extendFirstApprovedOffer(${loan.id})">📤 Extend Offer</button>`);
    }
    if (loan.status === 'Accepted') {
        actions.push(`<button class="btn-modern btn-primary" onclick="advanceLoanStatus(${loan.id}, 'Documentation Sent')">📄 Send Documentation</button>`);
    }
    if (loan.status === 'Documentation Sent') {
        actions.push(`<button class="btn-modern btn-success" onclick="advanceLoanStatus(${loan.id}, 'Funded')">💰 Mark as Funded</button>`);
    }

    // Withdrawal action (always available for active loans)
    const terminalStatuses = ['Expired', 'Declined', 'Withdrawn', 'Funded'];
    if (!terminalStatuses.includes(loan.status)) {
        actions.push(`<button class="btn-modern btn-danger" onclick="withdrawLoan(${loan.id})">🚫 Withdraw Loan</button>`);
    }

    container.innerHTML = `<div class="loan-action-group">${actions.join('')}</div>`;
}

// ==================== LOAN MODAL FUNCTIONS ====================

/**
 * Show create loan modal
 */
function showCreateLoanModal() {
    const modal = document.getElementById('createLoanModal');

    // Populate opportunity dropdown
    const oppSelect = document.getElementById('loanOpportunityId');
    oppSelect.innerHTML = '<option value="">-- Select Opportunity --</option>' +
        allOpportunities.map(o => `<option value="${o.id}">${o.name}</option>`).join('');

    // Populate advisor dropdown
    const advSelect = document.getElementById('loanAdvisorId');
    advSelect.innerHTML = '<option value="">-- Select Advisor --</option>' +
        allProspects.map(p => `<option value="${p.id}">${p.firstName} ${p.lastName}</option>`).join('');

    // Populate owner dropdown
    const ownerSelect = document.getElementById('loanOwnerId');
    ownerSelect.innerHTML = '<option value="">-- Select Owner --</option>' +
        allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    modal.style.display = 'flex';
}

function closeCreateLoanModal() {
    document.getElementById('createLoanModal').style.display = 'none';
}

function toggleLoanTypeFields() {
    const loanType = document.getElementById('loanType').value;
    const groupFields = document.getElementById('groupLoanFields');
    groupFields.style.display = loanType === 'ARGroup' ? 'block' : 'none';
}

/**
 * Create new loan
 */
async function createNewLoan() {
    const data = {
        loanType: document.getElementById('loanType').value,
        loanSubtype: document.getElementById('loanSubtype').value,
        opportunityId: document.getElementById('loanOpportunityId').value ? parseInt(document.getElementById('loanOpportunityId').value) : null,
        advisorId: document.getElementById('loanAdvisorId').value ? parseInt(document.getElementById('loanAdvisorId').value) : null,
        ownerId: document.getElementById('loanOwnerId').value ? parseInt(document.getElementById('loanOwnerId').value) : null,
        highestTAAmount: parseFloat(document.getElementById('loanHighestTAAmount').value) || 0,
        termYears: parseInt(document.getElementById('loanTermYears').value) || 9,
        interestRate: parseFloat(document.getElementById('loanInterestRate').value) || 0,
        expirationLogic: document.getElementById('loanExpirationLogic').value,
        noOfAdvisors: parseInt(document.getElementById('loanNoOfAdvisors').value) || 1,
        groupBreakOutMethod: document.getElementById('loanGroupBreakOutMethod').value
    };

    try {
        // Pass opportunityManager as 2nd parameter for automatic borrower creation
        const loan = await loanManager.createLoan(data, opportunityManager);
        await loadAllData();
        closeCreateLoanModal();

        // Show success message with borrower count for group loans
        if (data.loanType === 'ARGroup') {
            const borrowers = await loanManager.getBorrowersForLoan(loan.id);
            toastManager.success(
                `Loan ${loan.name} created successfully with ${borrowers.length} borrowers`,
                'Group Loan Created'
            );
        } else {
            toastManager.success(`Loan ${loan.name} created successfully`, 'Loan Created');
        }

        viewLoanDetail(loan.id);
    } catch (error) {
        toastManager.error('Failed to create loan: ' + error.message);
    }
}

/**
 * Show create offer modal
 */
function showCreateOfferModal() {
    const modal = document.getElementById('createOfferModal');
    document.getElementById('offerApprovedAmount').value = '';
    document.getElementById('offerLoanTerm').value = '9';
    document.getElementById('offerInterestRate').value = '';
    document.getElementById('offerLookbackPeriods').value = '0';
    document.getElementById('backendOfferFields').style.display = 'none';
    document.getElementById('workingCapitalFields').style.display = 'none';
    modal.style.display = 'flex';
}

function closeCreateOfferModal() {
    document.getElementById('createOfferModal').style.display = 'none';
}

function toggleOfferTypeFields() {
    const offerType = document.getElementById('offerType').value;
    document.getElementById('backendOfferFields').style.display = (offerType === 'Upfront' || offerType === 'Backend') ? 'block' : 'none';
    document.getElementById('workingCapitalFields').style.display = offerType === 'WorkingCapital' ? 'block' : 'none';
}

/**
 * Create new offer
 */
async function createNewOffer() {
    if (!currentLoanId) {
        toastManager.error('No loan selected');
        return;
    }

    const data = {
        offerType: document.getElementById('offerType').value,
        approvedAmount: parseFloat(document.getElementById('offerApprovedAmount').value) || 0,
        loanTerm: parseInt(document.getElementById('offerLoanTerm').value) || 9,
        interestRate: parseFloat(document.getElementById('offerInterestRate').value) || 0,
        lookbackPeriods: parseInt(document.getElementById('offerLookbackPeriods').value) || 0,
        lookbackPeriod: parseInt(document.getElementById('offerLookbackPeriod').value) || 12,
        backendBps: parseFloat(document.getElementById('offerBackendBps').value) || 0,
        backendHurdle: parseFloat(document.getElementById('offerBackendHurdle').value) || 0,
        workingCapitalAmount: parseFloat(document.getElementById('offerWorkingCapitalAmount').value) || 0
    };

    try {
        const offer = await loanManager.createOffer(currentLoanId, data);
        await loadAllData();
        closeCreateOfferModal();
        toastManager.success(`Offer ${offer.name} created successfully`, 'Offer Created');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to create offer: ' + error.message);
    }
}

/**
 * Extend offer
 */
async function extendOffer(offerId) {
    try {
        const offer = await loanManager.extendOffer(offerId);
        await loadAllData();
        toastManager.success(`Offer ${offer.name} extended successfully`, 'Offer Extended');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to extend offer: ' + error.message);
    }
}

/**
 * Extend first approved offer for a loan
 */
async function extendFirstApprovedOffer(loanId) {
    const offers = await loanManager.getOffersForLoan(loanId);
    const approvedOffer = offers.find(o => o.status === 'Approved');
    if (approvedOffer) {
        await extendOffer(approvedOffer.id);
    } else {
        toastManager.error('No approved offer to extend');
    }
}

/**
 * Show accept offer modal
 */
async function showAcceptOfferModal(offerId) {
    currentOfferId = offerId;
    const offer = await loanManager.getOffer(offerId);
    const loan = await loanManager.getLoan(offer.loanId);

    document.getElementById('acceptOfferName').value = offer.name;
    document.getElementById('acceptOfferApproved').value = loanManager.formatCurrency(offer.approvedAmount);
    document.getElementById('acceptOfferAmount').value = offer.approvedAmount;

    // Show borrower splits for group loans
    const borrowerSplitsSection = document.getElementById('borrowerSplitsSection');
    if (loan.loanType === 'ARGroup') {
        borrowerSplitsSection.style.display = 'block';
        const borrowers = await loanManager.getBorrowersForLoan(loan.id);
        renderBorrowerSplitsForm(borrowers, offer.approvedAmount);
    } else {
        borrowerSplitsSection.style.display = 'none';
    }

    document.getElementById('acceptOfferModal').style.display = 'flex';
}

function closeAcceptOfferModal() {
    document.getElementById('acceptOfferModal').style.display = 'none';
    currentOfferId = null;
}

/**
 * Render borrower splits form for group loan acceptance
 */
function renderBorrowerSplitsForm(borrowers, totalAmount) {
    const container = document.getElementById('borrowerSplitsContent');

    container.innerHTML = borrowers.map(borrower => {
        const advisor = allProspects.find(p => p.id === borrower.advisorId);
        const suggestedAmount = Math.round(totalAmount * (borrower.splitOfTotalAUM || 0) / 100);
        return `
            <div class="borrower-split-row" data-borrower-id="${borrower.id}">
                <div>
                    <label>${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'Unknown'}</label>
                    <div style="font-size: 11px; color: var(--gray-500);">AUM: ${borrower.splitOfTotalAUM || 0}%</div>
                </div>
                <div>
                    <label>Upfront TA</label>
                    <input type="number" class="borrower-upfront-ta" value="${suggestedAmount}" min="0">
                </div>
                <div>
                    <label>Working Capital</label>
                    <input type="number" class="borrower-working-capital" value="0" min="0">
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Confirm accept offer
 */
async function confirmAcceptOffer() {
    if (!currentOfferId) {
        toastManager.error('No offer selected');
        return;
    }

    const acceptData = {
        acceptedAmount: parseFloat(document.getElementById('acceptOfferAmount').value) || 0,
        hireDate: document.getElementById('acceptOfferHireDate').value || null
    };

    // Gather borrower splits for group loans
    const splitRows = document.querySelectorAll('.borrower-split-row');
    if (splitRows.length > 0) {
        acceptData.borrowerSplits = Array.from(splitRows).map(row => ({
            borrowerId: parseInt(row.dataset.borrowerId),
            acceptedUpfrontTA: parseFloat(row.querySelector('.borrower-upfront-ta').value) || 0,
            acceptedWorkingCapital: parseFloat(row.querySelector('.borrower-working-capital').value) || 0
        }));
    }

    try {
        const result = await loanManager.acceptOffer(currentOfferId, opportunityManager, acceptData);
        await loadAllData();
        closeAcceptOfferModal();

        let message = `Offer accepted successfully`;
        if (result.backends.length > 0) {
            message += `. ${result.backends.length} backend loan(s) created`;
        }
        if (result.distros.length > 0) {
            message += `. ${result.distros.length} distro loan(s) created`;
        }

        toastManager.success(message, 'Offer Accepted');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to accept offer: ' + error.message);
    }
}

/**
 * Decline offer
 */
async function declineOffer(offerId) {
    if (!confirm('Are you sure you want to decline this offer?')) return;

    try {
        await loanManager.declineOffer(offerId);
        await loadAllData();
        toastManager.success('Offer declined', 'Offer Declined');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to decline offer: ' + error.message);
    }
}

/**
 * Advance loan status
 */
async function advanceLoanStatus(loanId, newStatus) {
    try {
        await loanManager.updateLoanStatus(loanId, newStatus);
        await loadAllData();
        toastManager.success(`Loan status updated to ${newStatus}`, 'Status Updated');
        viewLoanDetail(loanId);
    } catch (error) {
        toastManager.error('Failed to update status: ' + error.message);
    }
}

/**
 * Withdraw loan
 */
async function withdrawLoan(loanId) {
    if (!confirm('Are you sure you want to withdraw this loan? This action cannot be undone.')) return;

    try {
        await loanManager.updateLoanStatus(loanId, 'Withdrawn');
        await loadAllData();
        toastManager.success('Loan withdrawn', 'Loan Withdrawn');
        viewLoanDetail(loanId);
    } catch (error) {
        toastManager.error('Failed to withdraw loan: ' + error.message);
    }
}

/**
 * Show add borrower modal
 */
function showAddBorrowerModal() {
    const modal = document.getElementById('addBorrowerModal');

    // Populate advisor dropdown
    const advSelect = document.getElementById('borrowerAdvisorId');
    advSelect.innerHTML = '<option value="">-- Select Advisor --</option>' +
        allProspects.map(p => `<option value="${p.id}">${p.firstName} ${p.lastName}</option>`).join('');

    // Clear fields
    document.getElementById('borrowerPriorFirm').value = '';
    document.getElementById('borrowerPriorFirmType').value = '';
    document.getElementById('borrowerSplitAUM').value = '';
    document.getElementById('borrowerSplitGDC').value = '';

    modal.style.display = 'flex';
}

function closeAddBorrowerModal() {
    document.getElementById('addBorrowerModal').style.display = 'none';
}

/**
 * Add borrower to loan
 */
async function addBorrowerToLoan() {
    if (!currentLoanId) {
        toastManager.error('No loan selected');
        return;
    }

    const advisorId = document.getElementById('borrowerAdvisorId').value;
    if (!advisorId) {
        toastManager.error('Please select an advisor');
        return;
    }

    const data = {
        advisorId: parseInt(advisorId),
        priorFirm: document.getElementById('borrowerPriorFirm').value,
        priorFirmType: document.getElementById('borrowerPriorFirmType').value,
        splitOfTotalAUM: parseFloat(document.getElementById('borrowerSplitAUM').value) || 0,
        splitOfTotalGDC: parseFloat(document.getElementById('borrowerSplitGDC').value) || 0
    };

    try {
        await loanManager.addBorrower(currentLoanId, data);
        await loadAllData();
        closeAddBorrowerModal();
        toastManager.success('Borrower added successfully', 'Borrower Added');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to add borrower: ' + error.message);
    }
}

/**
 * Delete borrower
 */
async function deleteBorrower(borrowerId) {
    if (!confirm('Are you sure you want to remove this borrower?')) return;

    try {
        await loanManager.deleteBorrower(borrowerId);
        await loadAllData();
        toastManager.success('Borrower removed', 'Borrower Removed');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to remove borrower: ' + error.message);
    }
}

/**
 * Show edit loan modal
 */
async function showEditLoanModal() {
    if (!currentLoanId) return;

    const loan = await loanManager.getLoan(currentLoanId);
    const modal = document.getElementById('editLoanModal');

    document.getElementById('editLoanName').value = loan.name;
    document.getElementById('editLoanStatus').value = loan.status;
    document.getElementById('editLoanHighestTAAmount').value = loan.highestTAAmount || '';
    document.getElementById('editLoanFundingAmount').value = loan.fundingAmount || '';
    document.getElementById('editLoanTermYears').value = loan.termYears || 9;
    document.getElementById('editLoanInterestRate').value = loan.interestRate || '';

    // Populate owner dropdown
    const ownerSelect = document.getElementById('editLoanOwnerId');
    ownerSelect.innerHTML = '<option value="">-- Select Owner --</option>' +
        allUsers.map(u => `<option value="${u.id}" ${u.id === loan.ownerId ? 'selected' : ''}>${u.name}</option>`).join('');

    modal.style.display = 'flex';
}

function closeEditLoanModal() {
    document.getElementById('editLoanModal').style.display = 'none';
}

/**
 * Save loan edits
 */
async function saveLoanEdits() {
    if (!currentLoanId) return;

    const updates = {
        status: document.getElementById('editLoanStatus').value,
        ownerId: document.getElementById('editLoanOwnerId').value ? parseInt(document.getElementById('editLoanOwnerId').value) : null,
        highestTAAmount: parseFloat(document.getElementById('editLoanHighestTAAmount').value) || 0,
        fundingAmount: parseFloat(document.getElementById('editLoanFundingAmount').value) || 0,
        termYears: parseInt(document.getElementById('editLoanTermYears').value) || 9,
        interestRate: parseFloat(document.getElementById('editLoanInterestRate').value) || 0
    };

    try {
        await loanManager.updateLoan(currentLoanId, updates);
        await loadAllData();
        closeEditLoanModal();
        toastManager.success('Loan updated successfully', 'Loan Updated');
        viewLoanDetail(currentLoanId);
    } catch (error) {
        toastManager.error('Failed to update loan: ' + error.message);
    }
}

// ==================== FUNDING PROCESS FUNCTIONS ====================

let currentFundingAction = null;
let currentFundingLoanId = null;

/**
 * Switch between underwriting and funding loan views
 */
function switchLoanView(view) {
    const underwritingView = document.getElementById('loanUnderwritingView');
    const fundingView = document.getElementById('loanFundingView');
    const toggleBtns = document.querySelectorAll('#loanViewToggle .btn-toggle');

    if (view === 'funding') {
        underwritingView.style.display = 'none';
        fundingView.style.display = 'block';
        toggleBtns[0].classList.remove('active');
        toggleBtns[1].classList.add('active');
        renderFundingPipeline();
    } else {
        underwritingView.style.display = 'block';
        fundingView.style.display = 'none';
        toggleBtns[0].classList.add('active');
        toggleBtns[1].classList.remove('active');
        renderLoanPipeline();
    }
}

/**
 * Render funding pipeline with loans in funding phase
 */
async function renderFundingPipeline() {
    const container = document.getElementById('fundingPipeline');
    const countBadge = document.getElementById('fundingPipelineCount');
    const attentionCard = document.getElementById('fundingAttentionCard');
    const attentionContent = document.getElementById('fundingAttentionContent');

    if (!container) return;

    // Get loans in funding phase
    const fundingLoans = allLoans.filter(l =>
        !l.isDistro && !l.isBackend && loanManager.isInFundingPhase(l)
    );

    // Also include completed funding (Funded, Processed - No Upfront)
    const completedLoans = allLoans.filter(l =>
        !l.isDistro && !l.isBackend &&
        (l.status === 'Funded' || l.status === 'Processed - No Upfront')
    );

    const allFundingLoans = [...fundingLoans, ...completedLoans];

    // Update count
    if (countBadge) {
        countBadge.textContent = `${fundingLoans.length} in progress`;
    }

    // Define funding stages
    const stages = [
        { key: 'ready', label: 'Ready for Funding', statuses: ['Accepted'] },
        { key: 'review', label: 'Agreement Review', statuses: ['Agreement Submitted for Approval', 'Document Approval Rejected'] },
        { key: 'sent', label: 'Awaiting Signature', statuses: ['Documentation Sent'] },
        { key: 'signed', label: 'Signed', statuses: ['Documentation Signed'] },
        { key: 'final', label: 'Final Review', statuses: ['Funding Review'] },
        { key: 'complete', label: 'Complete', statuses: ['Funded', 'Processed - No Upfront'] }
    ];

    container.innerHTML = stages.map(stage => {
        const stageLoans = allFundingLoans.filter(l => stage.statuses.includes(l.status));
        return `
            <div class="funding-stage">
                <div class="funding-stage-header ${stage.key}">
                    <span class="funding-stage-title">${stage.label}</span>
                    <span class="funding-stage-count">${stageLoans.length}</span>
                </div>
                <div class="funding-stage-cards">
                    ${stageLoans.length === 0 ?
                        '<div style="text-align:center;color:var(--gray-400);padding:20px;font-size:12px;">No loans</div>' :
                        stageLoans.map(loan => renderFundingCard(loan)).join('')
                    }
                </div>
            </div>
        `;
    }).join('');

    // Show needs attention section
    const needsAttention = allFundingLoans.filter(l =>
        ['Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'].includes(l.status)
    );

    if (needsAttention.length > 0 && attentionCard) {
        attentionCard.style.display = 'block';
        attentionContent.innerHTML = needsAttention.map(loan => {
            const advisor = allProspects.find(p => p.id === loan.advisorId);
            const statusClass = loan.status === 'Amendment Needed' ? 'amendment' :
                               loan.status === 'Decline to Sign' ? 'decline' :
                               loan.status === 'Documentation Expired' ? 'expired' : 'rejected';
            return `
                <div class="attention-item" onclick="viewLoanDetail(${loan.id})">
                    <div class="attention-icon">⚠️</div>
                    <div class="attention-info">
                        <div class="attention-title">${loan.name}</div>
                        <div class="attention-subtitle">${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'No advisor'}</div>
                    </div>
                    <span class="attention-status ${statusClass}">${loan.status}</span>
                </div>
            `;
        }).join('');
    } else if (attentionCard) {
        attentionCard.style.display = 'none';
    }
}

/**
 * Render a funding card for the pipeline
 */
function renderFundingCard(loan) {
    const advisor = allProspects.find(p => p.id === loan.advisorId);
    const needsAttention = ['Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'].includes(loan.status);
    const dateField = loan.documentationSentDate || loan.acceptedDate || loan.lastModifiedDate;

    return `
        <div class="funding-card ${needsAttention ? 'needs-attention' : ''}" onclick="viewLoanDetail(${loan.id})">
            <div class="funding-card-name">${loan.name}</div>
            <div class="funding-card-advisor">${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'No advisor'}</div>
            <div class="funding-card-amount">${loanManager.formatCurrency(loan.fundingAmount)}</div>
            <div class="funding-card-date">${dateField ? new Date(dateField).toLocaleDateString() : '-'}</div>
        </div>
    `;
}

/**
 * Render funding section in loan detail view
 */
function renderLoanFundingSection(loan) {
    const section = document.getElementById('loanFundingSection');
    const content = document.getElementById('loanFundingContent');

    if (!section || !content) return;

    // Only show for loans in or past the funding phase
    const fundingStatuses = [
        'Accepted', 'Agreement Submitted for Approval', 'Document Approval Rejected',
        'Documentation Sent', 'Documentation Signed', 'Funding Review',
        'Amendment Needed', 'Decline to Sign', 'Documentation Expired',
        'Funded', 'Processed - No Upfront'
    ];

    if (!fundingStatuses.includes(loan.status)) {
        section.style.display = 'none';
        return;
    }

    section.style.display = 'block';

    // Determine funding phase and banner style
    let bannerClass = 'ready';
    let bannerIcon = '📋';
    let bannerTitle = 'Ready for Funding';
    let bannerSubtitle = 'Submit agreement for approval to begin funding process';

    if (loan.status === 'Agreement Submitted for Approval') {
        bannerClass = 'in-progress';
        bannerIcon = '📝';
        bannerTitle = 'Agreement Under Review';
        bannerSubtitle = 'Waiting for document approval before sending';
    } else if (loan.status === 'Document Approval Rejected') {
        bannerClass = 'corrections';
        bannerIcon = '❌';
        bannerTitle = 'Document Approval Rejected';
        bannerSubtitle = loan.documentRejectionReason || 'Agreement needs revision';
    } else if (loan.status === 'Documentation Sent') {
        bannerClass = 'in-progress';
        bannerIcon = '✉️';
        bannerTitle = 'Awaiting E-Signature';
        bannerSubtitle = `Sent ${loan.documentationSentDate ? new Date(loan.documentationSentDate).toLocaleDateString() : '-'}`;
    } else if (loan.status === 'Documentation Signed') {
        bannerClass = 'signed';
        bannerIcon = '✅';
        bannerTitle = 'Documentation Signed';
        bannerSubtitle = `Signed ${loan.documentationSignedDate ? new Date(loan.documentationSignedDate).toLocaleDateString() : '-'}`;
    } else if (loan.status === 'Funding Review') {
        bannerClass = 'in-progress';
        bannerIcon = '🔍';
        bannerTitle = 'Final Funding Review';
        bannerSubtitle = 'Reviewing for final approval';
    } else if (loan.status === 'Amendment Needed') {
        bannerClass = 'corrections';
        bannerIcon = '📝';
        bannerTitle = 'Amendment Required';
        bannerSubtitle = loan.amendmentReason || 'Agreement needs amendment';
    } else if (loan.status === 'Decline to Sign') {
        bannerClass = 'corrections';
        bannerIcon = '🚫';
        bannerTitle = 'Advisor Declined to Sign';
        bannerSubtitle = loan.declineToSignReason || 'Advisor declined the agreement';
    } else if (loan.status === 'Documentation Expired') {
        bannerClass = 'corrections';
        bannerIcon = '⏰';
        bannerTitle = 'Documentation Expired';
        bannerSubtitle = 'Agreement expired - needs to be resent';
    } else if (loan.status === 'Funded') {
        bannerClass = 'complete';
        bannerIcon = '🎉';
        bannerTitle = 'Funded!';
        bannerSubtitle = `Funded ${loan.fundedDate ? new Date(loan.fundedDate).toLocaleDateString() : '-'}`;
    } else if (loan.status === 'Processed - No Upfront') {
        bannerClass = 'complete';
        bannerIcon = '✔️';
        bannerTitle = 'Processed (No Upfront)';
        bannerSubtitle = loan.noUpfrontReason || 'No upfront funding required';
    }

    // Build progress steps
    const progressSteps = buildFundingProgressSteps(loan);

    // Build funding details
    const fundingDetails = `
        <div class="funding-details-grid">
            <div class="funding-detail-item">
                <span class="funding-detail-label">Funding Amount</span>
                <span class="funding-detail-value">${loanManager.formatCurrency(loan.fundingAmount)}</span>
            </div>
            <div class="funding-detail-item">
                <span class="funding-detail-label">Funding Initiated</span>
                <span class="funding-detail-value">${loan.fundingInitiatedDate ? new Date(loan.fundingInitiatedDate).toLocaleDateString() : '-'}</span>
            </div>
            <div class="funding-detail-item">
                <span class="funding-detail-label">Funding Type</span>
                <span class="funding-detail-value">${loan.fundingLoanType || 'Standard'}</span>
            </div>
            <div class="funding-detail-item">
                <span class="funding-detail-label">E-Signature Status</span>
                <span class="funding-detail-value esign-status ${(loan.eSignatureStatus || 'Not Started').toLowerCase().replace(/\s+/g, '-')}">${loan.eSignatureStatus || 'Not Started'}</span>
            </div>
            ${loan.servicingLoanId ? `
            <div class="funding-detail-item">
                <span class="funding-detail-label">Servicing Loan ID</span>
                <span class="funding-detail-value">${loan.servicingLoanId}</span>
            </div>
            ` : ''}
        </div>
    `;

    // Build action buttons based on current status
    const actions = buildFundingActions(loan);

    content.innerHTML = `
        <div class="funding-status-banner ${bannerClass}">
            <div class="funding-status-icon">${bannerIcon}</div>
            <div class="funding-status-info">
                <div class="funding-status-title">${bannerTitle}</div>
                <div class="funding-status-subtitle">${bannerSubtitle}</div>
            </div>
        </div>
        ${progressSteps}
        ${fundingDetails}
        ${actions}
    `;
}

/**
 * Build funding progress steps visualization
 */
function buildFundingProgressSteps(loan) {
    const steps = [
        { label: 'Accepted', done: true },
        { label: 'Agreement', done: ['Agreement Submitted for Approval', 'Documentation Sent', 'Documentation Signed', 'Funding Review', 'Funded', 'Processed - No Upfront'].includes(loan.status) },
        { label: 'Sent', done: ['Documentation Sent', 'Documentation Signed', 'Funding Review', 'Funded'].includes(loan.status) },
        { label: 'Signed', done: ['Documentation Signed', 'Funding Review', 'Funded'].includes(loan.status) },
        { label: 'Funded', done: loan.status === 'Funded' || loan.status === 'Processed - No Upfront' }
    ];

    // Mark current step
    const currentStepMap = {
        'Accepted': 0,
        'Agreement Submitted for Approval': 1,
        'Document Approval Rejected': 1,
        'Documentation Sent': 2,
        'Documentation Signed': 3,
        'Funding Review': 3,
        'Amendment Needed': 2,
        'Decline to Sign': 2,
        'Documentation Expired': 2,
        'Funded': 4,
        'Processed - No Upfront': 4
    };

    const currentIdx = currentStepMap[loan.status] ?? 0;
    const errorStatuses = ['Amendment Needed', 'Decline to Sign', 'Documentation Expired', 'Document Approval Rejected'];
    const isError = errorStatuses.includes(loan.status);

    return `
        <div class="funding-progress">
            ${steps.map((step, i) => `
                <div class="funding-progress-step ${step.done && i < currentIdx ? 'completed' : ''} ${i === currentIdx ? (isError ? 'error' : 'current') : ''}">
                    <div class="funding-progress-dot">
                        ${step.done && i < currentIdx ? '✓' : (i === currentIdx && isError ? '!' : i + 1)}
                    </div>
                    <div class="funding-progress-label">${step.label}</div>
                </div>
                ${i < steps.length - 1 ? `<div class="funding-progress-connector ${step.done && i < currentIdx ? 'completed' : ''}"></div>` : ''}
            `).join('')}
        </div>
    `;
}

/**
 * Build funding action buttons based on loan status
 */
function buildFundingActions(loan) {
    let actions = [];

    switch (loan.status) {
        case 'Accepted':
            actions.push({ label: '📝 Submit Agreement for Approval', action: 'submitAgreement', primary: true });
            actions.push({ label: '⏭️ Process as No Upfront', action: 'noUpfront', warning: true });
            break;
        case 'Agreement Submitted for Approval':
            actions.push({ label: '✉️ Send Agreement', action: 'sendAgreement', primary: true });
            actions.push({ label: '❌ Reject Document Approval', action: 'rejectDocApproval', danger: true });
            break;
        case 'Document Approval Rejected':
            actions.push({ label: '📝 Resubmit Agreement', action: 'submitAgreement', primary: true });
            break;
        case 'Documentation Sent':
            actions.push({ label: '✅ Record Signature', action: 'recordSignature', primary: true });
            actions.push({ label: '📝 Request Amendment', action: 'requestAmendment', warning: true });
            actions.push({ label: '🚫 Record Decline to Sign', action: 'recordDecline', danger: true });
            actions.push({ label: '⏰ Mark as Expired', action: 'markExpired', danger: true });
            break;
        case 'Documentation Signed':
            actions.push({ label: '🔍 Move to Funding Review', action: 'moveToReview', primary: true });
            break;
        case 'Funding Review':
            actions.push({ label: '✅ Approve Funding', action: 'approveFunding', primary: true });
            actions.push({ label: '❌ Reject Review', action: 'rejectReview', danger: true });
            actions.push({ label: '⚠️ Flag Incorrect Terms', action: 'incorrectTerms', warning: true });
            break;
        case 'Amendment Needed':
        case 'Decline to Sign':
        case 'Documentation Expired':
            actions.push({ label: '📝 Resubmit Agreement', action: 'submitAgreement', primary: true });
            break;
    }

    if (actions.length === 0) return '';

    return `
        <div class="funding-actions">
            ${actions.map(a => `
                <button class="btn-modern ${a.primary ? 'btn-funding-primary' : ''} ${a.warning ? 'btn-funding-warning' : ''} ${a.danger ? 'btn-funding-danger' : ''}"
                        onclick="showFundingActionModal('${a.action}', ${loan.id})">
                    ${a.label}
                </button>
            `).join('')}
        </div>
    `;
}

/**
 * Show funding action modal
 */
function showFundingActionModal(action, loanId) {
    currentFundingAction = action;
    currentFundingLoanId = loanId;

    const modal = document.getElementById('fundingActionModal');
    const title = document.getElementById('fundingActionTitle');
    const subtitle = document.getElementById('fundingActionSubtitle');
    const description = document.getElementById('fundingActionDescription');
    const icon = document.getElementById('fundingActionIcon');
    const confirmBtn = document.getElementById('fundingActionConfirmBtn');

    // Hide all field groups
    document.getElementById('submitApprovalFields').style.display = 'none';
    document.getElementById('reasonFields').style.display = 'none';
    document.getElementById('incorrectTermsFields').style.display = 'none';
    document.getElementById('noUpfrontFields').style.display = 'none';

    // Configure modal based on action
    switch (action) {
        case 'submitAgreement':
            title.textContent = 'Submit Agreement for Approval';
            subtitle.textContent = 'Prepare Funding Agreement';
            description.textContent = 'Complete the agreement details before submitting for approval.';
            icon.textContent = '📝';
            document.getElementById('submitApprovalFields').style.display = 'block';
            confirmBtn.textContent = 'Submit for Approval';
            break;
        case 'sendAgreement':
            title.textContent = 'Send Agreement for E-Signature';
            subtitle.textContent = 'Send Documentation';
            description.textContent = 'This will send the agreement to the advisor for e-signature. Confirm to proceed.';
            icon.textContent = '✉️';
            confirmBtn.textContent = 'Send Agreement';
            break;
        case 'rejectDocApproval':
            title.textContent = 'Reject Document Approval';
            subtitle.textContent = 'Document Rejection';
            description.textContent = 'Provide a reason for rejecting the document approval.';
            icon.textContent = '❌';
            document.getElementById('reasonFields').style.display = 'block';
            document.getElementById('reasonLabel').textContent = 'Rejection Reason';
            confirmBtn.textContent = 'Reject Approval';
            break;
        case 'recordSignature':
            title.textContent = 'Record Signature Completion';
            subtitle.textContent = 'Signature Received';
            description.textContent = 'Confirm that the advisor has signed the documentation.';
            icon.textContent = '✅';
            confirmBtn.textContent = 'Record Signature';
            break;
        case 'requestAmendment':
            title.textContent = 'Request Agreement Amendment';
            subtitle.textContent = 'Amendment Needed';
            description.textContent = 'Specify what needs to be amended in the agreement.';
            icon.textContent = '📝';
            document.getElementById('reasonFields').style.display = 'block';
            document.getElementById('reasonLabel').textContent = 'Amendment Reason';
            confirmBtn.textContent = 'Request Amendment';
            break;
        case 'recordDecline':
            title.textContent = 'Record Decline to Sign';
            subtitle.textContent = 'Advisor Declined';
            description.textContent = 'Record that the advisor has declined to sign the agreement.';
            icon.textContent = '🚫';
            document.getElementById('reasonFields').style.display = 'block';
            document.getElementById('reasonLabel').textContent = 'Decline Reason';
            confirmBtn.textContent = 'Record Decline';
            break;
        case 'markExpired':
            title.textContent = 'Mark Documentation as Expired';
            subtitle.textContent = 'Documentation Expired';
            description.textContent = 'This will mark the agreement as expired. The agreement will need to be resent.';
            icon.textContent = '⏰';
            confirmBtn.textContent = 'Mark Expired';
            break;
        case 'moveToReview':
            title.textContent = 'Move to Funding Review';
            subtitle.textContent = 'Final Review';
            description.textContent = 'Move this loan to final funding review for approval.';
            icon.textContent = '🔍';
            confirmBtn.textContent = 'Move to Review';
            break;
        case 'approveFunding':
            title.textContent = 'Approve Funding';
            subtitle.textContent = 'Final Approval';
            description.textContent = 'This will approve the funding and create the loan in the servicing platform. This action cannot be undone.';
            icon.textContent = '✅';
            confirmBtn.textContent = 'Approve Funding';
            break;
        case 'rejectReview':
            title.textContent = 'Reject Funding Review';
            subtitle.textContent = 'Review Rejection';
            description.textContent = 'Provide a reason for rejecting the funding review.';
            icon.textContent = '❌';
            document.getElementById('reasonFields').style.display = 'block';
            document.getElementById('reasonLabel').textContent = 'Rejection Reason';
            confirmBtn.textContent = 'Reject Review';
            break;
        case 'incorrectTerms':
            title.textContent = 'Flag Incorrect Terms';
            subtitle.textContent = 'Terms Issue';
            description.textContent = 'Describe which terms are incorrect and need to be fixed.';
            icon.textContent = '⚠️';
            document.getElementById('incorrectTermsFields').style.display = 'block';
            confirmBtn.textContent = 'Flag Terms';
            break;
        case 'noUpfront':
            title.textContent = 'Process as No Upfront';
            subtitle.textContent = 'No Upfront Funding';
            description.textContent = 'Process this loan without upfront funding (backend only or working capital).';
            icon.textContent = '⏭️';
            document.getElementById('noUpfrontFields').style.display = 'block';
            confirmBtn.textContent = 'Process No Upfront';
            break;
    }

    modal.style.display = 'flex';
}

/**
 * Close funding action modal
 */
function closeFundingActionModal() {
    document.getElementById('fundingActionModal').style.display = 'none';
    currentFundingAction = null;
    currentFundingLoanId = null;

    // Clear form fields
    document.getElementById('fundingTemplate').value = 'Standard';
    document.getElementById('fundingDisbursementMemo').value = '';
    document.getElementById('fundingBankAddress').value = '';
    document.getElementById('fundingReason').value = '';
    document.getElementById('incorrectTermsDescription').value = '';
    document.getElementById('noUpfrontReason').value = 'Backend Only';
}

/**
 * Confirm funding action
 */
async function confirmFundingAction() {
    if (!currentFundingAction || !currentFundingLoanId) return;

    try {
        switch (currentFundingAction) {
            case 'submitAgreement':
                await loanManager.submitAgreementForApproval(currentFundingLoanId, {
                    fundingTemplate: document.getElementById('fundingTemplate').value,
                    disbursementMemo: document.getElementById('fundingDisbursementMemo').value,
                    verifiedBankAddress: document.getElementById('fundingBankAddress').value
                });
                toastManager.success('Agreement submitted for approval', 'Agreement Submitted');
                break;
            case 'sendAgreement':
                await loanManager.sendAgreement(currentFundingLoanId);
                toastManager.success('Agreement sent for e-signature', 'Agreement Sent');
                break;
            case 'rejectDocApproval':
                await loanManager.rejectDocumentApproval(currentFundingLoanId,
                    document.getElementById('fundingReason').value);
                toastManager.success('Document approval rejected', 'Approval Rejected');
                break;
            case 'recordSignature':
                await loanManager.recordSignature(currentFundingLoanId);
                toastManager.success('Signature recorded', 'Signature Complete');
                break;
            case 'requestAmendment':
                await loanManager.requestAmendment(currentFundingLoanId,
                    document.getElementById('fundingReason').value);
                toastManager.success('Amendment requested', 'Amendment Needed');
                break;
            case 'recordDecline':
                await loanManager.recordDeclineToSign(currentFundingLoanId,
                    document.getElementById('fundingReason').value);
                toastManager.success('Decline to sign recorded', 'Decline Recorded');
                break;
            case 'markExpired':
                await loanManager.recordDocumentationExpired(currentFundingLoanId);
                toastManager.success('Documentation marked as expired', 'Expired');
                break;
            case 'moveToReview':
                await loanManager.moveToFundingReview(currentFundingLoanId);
                toastManager.success('Moved to funding review', 'Funding Review');
                break;
            case 'approveFunding':
                await loanManager.approveFunding(currentFundingLoanId);
                toastManager.success('Funding approved! Loan created in servicing platform.', 'Funded!');
                break;
            case 'rejectReview':
                await loanManager.rejectFundingReview(currentFundingLoanId,
                    document.getElementById('fundingReason').value);
                toastManager.success('Funding review rejected', 'Review Rejected');
                break;
            case 'incorrectTerms':
                await loanManager.flagIncorrectTerms(currentFundingLoanId,
                    document.getElementById('incorrectTermsDescription').value);
                toastManager.success('Incorrect terms flagged', 'Terms Flagged');
                break;
            case 'noUpfront':
                const noUpfrontReasonEl = document.getElementById('noUpfrontReason');
                let reason = noUpfrontReasonEl.value;
                if (reason === 'Other') {
                    reason = document.getElementById('noUpfrontOtherReason').value || 'Other';
                }
                await loanManager.processNoUpfront(currentFundingLoanId, reason);
                toastManager.success('Processed as No Upfront', 'No Upfront');
                break;
        }

        const loanIdToView = currentFundingLoanId;
        await loadAllData();
        closeFundingActionModal();
        viewLoanDetail(loanIdToView);
    } catch (error) {
        toastManager.error('Action failed: ' + error.message);
    }
}

/**
 * Handle No Upfront reason change
 */
document.addEventListener('DOMContentLoaded', () => {
    const noUpfrontSelect = document.getElementById('noUpfrontReason');
    if (noUpfrontSelect) {
        noUpfrontSelect.addEventListener('change', function() {
            const otherField = document.getElementById('noUpfrontOtherField');
            if (otherField) {
                otherField.style.display = this.value === 'Other' ? 'block' : 'none';
            }
        });
    }
});

// ==================== CASE MANAGEMENT FUNCTIONS ====================

/**
 * Render Case Pipeline (Kanban board by status)
 */
function renderCasePipeline() {
    const container = document.getElementById('casePipelineKanban');
    if (!container) return;

    const statuses = [
        'Preparing for Onboarding',
        'Actively Onboarding',
        'Open Exam Window',
        'Actively Transitioning Business',
        'Transition Complete',
        'Withdrawn'
    ];
    const statusLabels = {
        'Preparing for Onboarding': 'Preparing',
        'Actively Onboarding': 'Onboarding',
        'Open Exam Window': 'Exam Window',
        'Actively Transitioning': 'Transitioning',
        'Transition Complete': 'Complete',
        'Withdrawn': 'Withdrawn'
    };

    const statusClasses = {
        'Preparing for Onboarding': 'preparing',
        'Actively Onboarding': 'actively-onboarding',
        'Open Exam Window': 'open-exam-window',
        'Actively Transitioning': 'actively-transitioning',
        'Transition Complete': 'transition-complete',
        'Withdrawn': 'withdrawn'
    };

    container.innerHTML = statuses.map(status => {
        const casesInStatus = allCases.filter(c => c.status === status);
        return `
            <div class="case-pipeline-column">
                <div class="case-pipeline-header ${statusClasses[status]}">
                    <span>${statusLabels[status] || status}</span>
                    <span class="count">${casesInStatus.length}</span>
                </div>
                <div class="case-pipeline-cards">
                    ${casesInStatus.length === 0 ?
                        '<div class="case-empty-state"><span class="case-empty-state-icon">📂</span><span class="case-empty-state-text">No cases</span></div>' :
                        casesInStatus.map(c => renderCasePipelineCard(c)).join('')
                    }
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Render a single case card for pipeline
 */
function renderCasePipelineCard(caseItem) {
    const advisor = allProspects.find(p => p.id === caseItem.accountId);
    const typeClass = (caseItem.caseType || '').toLowerCase().replace(/\s+/g, '-');

    // Get review status mini-badges
    let reviewBadges = '';
    if (caseItem.backgroundReviewStatus) {
        const brShort = caseItem.backgroundReviewStatus === 'Approved' ? '✓BR' :
                       caseItem.backgroundReviewStatus === 'Denied' ? '✗BR' : 'BR';
        reviewBadges += `<span class="mini-badge" style="background:#dbeafe;color:#1e40af;">${brShort}</span>`;
    }
    if (caseItem.obaReviewStatus) {
        const obaShort = caseItem.obaReviewStatus === 'OBA Review Completed' ? '✓OBA' : 'OBA';
        reviewBadges += `<span class="mini-badge" style="background:#fef3c7;color:#92400e;">${obaShort}</span>`;
    }
    if (caseItem.mrrStatus) {
        const mrrShort = caseItem.mrrStatus === 'Complete' ? '✓MRR' : 'MRR';
        reviewBadges += `<span class="mini-badge" style="background:#e0e7ff;color:#4f46e5;">${mrrShort}</span>`;
    }

    return `
        <div class="case-card" onclick="viewCaseDetail(${caseItem.id})">
            <div class="case-card-header">
                <span class="case-card-number">${caseItem.caseNumber}</span>
                <span class="case-card-type ${typeClass}">${caseItem.caseType || 'Unknown'}</span>
            </div>
            <div class="case-card-subject">${caseItem.subject || 'No subject'}</div>
            <div class="case-card-advisor">👤 ${advisor ? `${advisor.firstName} ${advisor.lastName}` : 'No Advisor'}</div>
            ${reviewBadges ? `<div class="case-card-reviews">${reviewBadges}</div>` : ''}
        </div>
    `;
}

/**
 * Render Case Table
 */
function renderCaseTable() {
    const container = document.getElementById('caseTable');
    if (!container) return;

    const typeFilter = document.getElementById('caseTableTypeFilter')?.value || '';
    const statusFilter = document.getElementById('caseTableStatusFilter')?.value || '';
    const searchFilter = document.getElementById('caseSearchInput')?.value?.toLowerCase() || '';

    let filtered = allCases;

    if (typeFilter) {
        filtered = filtered.filter(c => c.caseType === typeFilter);
    }
    if (statusFilter) {
        filtered = filtered.filter(c => c.status === statusFilter);
    }
    if (searchFilter) {
        filtered = filtered.filter(c =>
            (c.caseNumber || '').toLowerCase().includes(searchFilter) ||
            (c.subject || '').toLowerCase().includes(searchFilter)
        );
    }

    if (filtered.length === 0) {
        container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--gray-500);">No cases found</div>';
        return;
    }

    container.innerHTML = `
        <table class="case-table">
            <thead>
                <tr>
                    <th>Case Number</th>
                    <th>Subject</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Advisor</th>
                    <th>Owner</th>
                    <th>Hire Date</th>
                </tr>
            </thead>
            <tbody>
                ${filtered.map(c => {
                    const advisor = allProspects.find(p => p.id === c.accountId);
                    const owner = allUsers.find(u => u.id === c.ownerId);
                    const statusClass = caseManager.getStatusBadgeClass(c.status);
                    return `
                        <tr onclick="viewCaseDetail(${c.id})">
                            <td class="case-number">${c.caseNumber}</td>
                            <td>${c.subject || '-'}</td>
                            <td><span class="case-card-type ${(c.caseType || '').toLowerCase().replace(/\s+/g, '-')}">${c.caseType || '-'}</span></td>
                            <td><span class="case-status-badge ${statusClass}">${c.status}</span></td>
                            <td>${advisor ? `${advisor.firstName} ${advisor.lastName}` : '-'}</td>
                            <td>${owner ? owner.name : '-'}</td>
                            <td>${c.dateOfHireAffiliation || '-'}</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

/**
 * Filter case table
 */
function filterCaseTable() {
    renderCaseTable();
}

/**
 * View Case Detail
 */
async function viewCaseDetail(caseId) {
    currentCaseId = caseId;
    const caseItem = await caseManager.getCase(caseId);
    if (!caseItem) {
        toastManager.error('Case not found');
        return;
    }

    const advisor = allProspects.find(p => p.id === caseItem.accountId);
    const opportunity = allOpportunities.find(o => o.id === caseItem.opportunityId);
    const owner = allUsers.find(u => u.id === caseItem.ownerId);
    const exams = await caseManager.getExamsForCase(caseId);
    const teamMembers = await caseManager.getTeamMembersForCase(caseId);
    const contactRoles = await caseManager.getContactRolesForCase(caseId);

    // Header
    document.getElementById('caseDetailNumber').textContent = caseItem.caseNumber;
    document.getElementById('caseDetailSubtitle').textContent = `${caseItem.caseType || 'Case'} • ${caseItem.status}`;

    // Render stage strip
    renderCaseStageStrip(caseItem);

    // Case Info Section
    const caseInfoContent = document.getElementById('caseInfoContent');
    if (caseInfoContent) {
        caseInfoContent.innerHTML = `
            <div class="detail-item"><span class="label">Case Number</span><span class="value">${caseItem.caseNumber}</span></div>
            <div class="detail-item"><span class="label">Subject</span><span class="value">${caseItem.subject || '-'}</span></div>
            <div class="detail-item"><span class="label">Type</span><span class="value"><span class="case-card-type ${(caseItem.caseType || '').toLowerCase().replace(/\s+/g, '-')}">${caseItem.caseType || '-'}</span></span></div>
            <div class="detail-item"><span class="label">Status</span><span class="value"><span class="case-status-badge ${caseManager.getStatusBadgeClass(caseItem.status)}">${caseItem.status}</span></span></div>
            <div class="detail-item"><span class="label">Owner</span><span class="value">${owner ? owner.name : '-'}</span></div>
            <div class="detail-item"><span class="label">Record Type</span><span class="value">${caseItem.recordType || '-'}</span></div>
        `;
    }

    // Advisor Section
    const caseAdvisorContent = document.getElementById('caseAdvisorContent');
    if (caseAdvisorContent) {
        caseAdvisorContent.innerHTML = `
            <div class="detail-item"><span class="label">Advisor Name</span><span class="value">${advisor ? `${advisor.firstName} ${advisor.lastName}` : '-'}</span></div>
            <div class="detail-item"><span class="label">Preferred Name</span><span class="value">${caseItem.preferredName || '-'}</span></div>
            <div class="detail-item"><span class="label">CRD Number</span><span class="value">${caseItem.crdNumber || (advisor ? advisor.crd : '-')}</span></div>
            <div class="detail-item"><span class="label">Rep ID</span><span class="value">${caseItem.repId || '-'}</span></div>
            <div class="detail-item"><span class="label">Affiliation Type</span><span class="value">${caseItem.affiliationType || '-'}</span></div>
            <div class="detail-item"><span class="label">Approved Affiliation</span><span class="value">${caseItem.approvedAffiliationType || '-'}</span></div>
            <div class="detail-item"><span class="label">Broker Dealer</span><span class="value">${caseItem.brokerDealer || '-'}</span></div>
        `;
    }

    // Kit Section
    const caseKitContent = document.getElementById('caseKitContent');
    if (caseKitContent) {
        caseKitContent.innerHTML = `
            <div class="detail-item"><span class="label">Email (Kit)</span><span class="value">${caseItem.emailKit || '-'}</span></div>
            <div class="detail-item"><span class="label">Cell Phone</span><span class="value">${caseItem.cellPhoneKit || '-'}</span></div>
            <div class="detail-item"><span class="label">Home Address</span><span class="value">${caseItem.homeAddress || '-'}</span></div>
            <div class="detail-item"><span class="label">Kit Received</span><span class="value">${caseItem.kitReceivedDate || '-'}</span></div>
        `;
    }

    // Background Review Section
    const caseBRContent = document.getElementById('caseBRContent');
    if (caseBRContent) {
        const brBadgeClass = caseItem.backgroundReviewStatus ? caseManager.getReviewStatusBadgeClass('BR', caseItem.backgroundReviewStatus) : '';
        caseBRContent.innerHTML = `
            <div class="detail-item"><span class="label">BR Status</span><span class="value">${caseItem.backgroundReviewStatus ? `<span class="review-badge ${brBadgeClass}">${caseItem.backgroundReviewStatus}</span>` : '-'}</span></div>
            <div class="detail-item"><span class="label">Status Date</span><span class="value">${caseItem.backgroundReviewStatusDate || '-'}</span></div>
            <div class="detail-item"><span class="label">Approval Date</span><span class="value">${caseItem.backgroundApprovalDate || '-'}</span></div>
            <div class="detail-item"><span class="label">Additional Info Required</span><span class="value">${caseItem.additionalInfoRequired || 'No'}</span></div>
        `;
    }

    // OBA Review Section
    const caseOBAContent = document.getElementById('caseOBAContent');
    if (caseOBAContent) {
        const obaBadgeClass = caseItem.obaReviewStatus ? caseManager.getReviewStatusBadgeClass('OBA', caseItem.obaReviewStatus) : '';
        caseOBAContent.innerHTML = `
            <div class="detail-item"><span class="label">OBA Status</span><span class="value">${caseItem.obaReviewStatus ? `<span class="review-badge ${obaBadgeClass}">${caseItem.obaReviewStatus}</span>` : '-'}</span></div>
            <div class="detail-item"><span class="label">Status Date</span><span class="value">${caseItem.obaReviewStatusDate || '-'}</span></div>
        `;
    }

    // MRR Section
    const caseMRRContent = document.getElementById('caseMRRContent');
    if (caseMRRContent) {
        const mrrBadgeClass = caseItem.mrrStatus ? caseManager.getReviewStatusBadgeClass('MRR', caseItem.mrrStatus) : '';
        caseMRRContent.innerHTML = `
            <div class="detail-item"><span class="label">MRR Status</span><span class="value">${caseItem.mrrStatus ? `<span class="review-badge ${mrrBadgeClass}">${caseItem.mrrStatus}</span>` : '-'}</span></div>
            <div class="detail-item"><span class="label">Status Date</span><span class="value">${caseItem.mrrStatusDate || '-'}</span></div>
        `;
    }

    // Form U4 Section
    const caseU4Content = document.getElementById('caseU4Content');
    if (caseU4Content) {
        caseU4Content.innerHTML = `
            <div class="detail-item"><span class="label">U4 Status</span><span class="value">${caseItem.formU4Status || '-'}</span></div>
            <div class="detail-item"><span class="label">State Registrations</span><span class="value">${caseItem.stateRegistrationsRequested || '-'}</span></div>
            <div class="detail-item"><span class="label">Securities Licenses</span><span class="value">${caseItem.securitiesLicenses || '-'}</span></div>
        `;
    }

    // Dates Section
    const caseDatesContent = document.getElementById('caseDatesContent');
    if (caseDatesContent) {
        caseDatesContent.innerHTML = `
            <div class="detail-item"><span class="label">Hire Date</span><span class="value" style="font-weight:600;color:var(--success);">${caseItem.dateOfHireAffiliation || '-'}</span></div>
            <div class="detail-item"><span class="label">Target TAT Date</span><span class="value">${caseItem.targetTATDate || '-'}</span></div>
            <div class="detail-item"><span class="label">DISAR Start Date</span><span class="value">${caseItem.disarStartDate || '-'}</span></div>
            <div class="detail-item"><span class="label">Created Date</span><span class="value">${caseItem.createdDate ? new Date(caseItem.createdDate).toLocaleDateString() : '-'}</span></div>
        `;
    }

    // Exams Section
    const caseExamsContent = document.getElementById('caseExamsContent');
    if (caseExamsContent) {
        if (exams.length === 0) {
            caseExamsContent.innerHTML = '<p style="color:var(--gray-500);padding:16px;">No exams requested</p>';
        } else {
            caseExamsContent.innerHTML = exams.map(exam => `
                <div class="exam-card">
                    <div class="exam-card-header">
                        <span class="exam-card-type">Series ${exam.examType}</span>
                        <span class="exam-card-result ${(exam.examResult || 'pending').toLowerCase()}">${exam.examResult || 'Pending'}</span>
                    </div>
                    <div class="exam-card-details">
                        <dt>Window Open</dt><dd>${exam.examWindowOpenDate || '-'}</dd>
                        <dt>Exam Date</dt><dd>${exam.examDate || '-'}</dd>
                    </div>
                </div>
            `).join('');
        }
    }

    // Team Section
    const caseTeamContent = document.getElementById('caseTeamContent');
    if (caseTeamContent) {
        if (teamMembers.length === 0) {
            caseTeamContent.innerHTML = '<p style="color:var(--gray-500);padding:16px;">No team members assigned</p>';
        } else {
            caseTeamContent.innerHTML = teamMembers.map(member => {
                const user = allUsers.find(u => u.id === member.userId);
                const initials = user ? user.name.split(' ').map(n => n[0]).join('').toUpperCase() : '??';
                return `
                    <div class="team-member-card">
                        <div class="team-member-avatar">${initials}</div>
                        <div class="team-member-info">
                            <div class="team-member-name">${user ? user.name : 'Unknown User'}</div>
                            <div class="team-member-role">${member.role}</div>
                        </div>
                        <button class="btn-sm btn-danger" onclick="removeTeamMember(${member.id})">✗</button>
                    </div>
                `;
            }).join('');
        }
    }

    // Relationships Section
    const caseRelationshipsContent = document.getElementById('caseRelationshipsContent');
    if (caseRelationshipsContent) {
        const linkedLoans = allLoans.filter(l => l.opportunityId === caseItem.opportunityId && !l.isDistro && !l.isBackend);
        caseRelationshipsContent.innerHTML = `
            <div class="detail-item" style="grid-column:1/-1;">
                <span class="label">Linked Opportunity</span>
                <span class="value">${opportunity ?
                    `<div class="linked-case-card" onclick="viewOpportunityDetail(${opportunity.id})" style="margin-top:8px;"><div class="linked-case-info"><span class="linked-case-number">${opportunity.name}</span><span class="linked-case-status">${opportunity.stageName}</span></div><span>→</span></div>` :
                    'No linked opportunity'}</span>
            </div>
            <div class="detail-item" style="grid-column:1/-1;">
                <span class="label">Linked Loans</span>
                <span class="value">${linkedLoans.length > 0 ?
                    linkedLoans.map(l => `<div class="linked-case-card" onclick="viewLoanDetail(${l.id})" style="margin-top:8px;"><div class="linked-case-info"><span class="linked-case-number">${l.name}</span><span class="linked-case-status">${l.status}</span></div><span>→</span></div>`).join('') :
                    'No linked loans'}</span>
            </div>
        `;
    }

    // Actions Section
    const caseActionsContent = document.getElementById('caseActionsContent');
    if (caseActionsContent) {
        const bauBadgeClass = getBauBadgeClass(caseItem.bauReadiness);
        caseActionsContent.innerHTML = `
            <div style="margin-bottom:16px;">
                <span class="label">BAU Readiness:</span>
                <span class="bau-badge ${bauBadgeClass}" style="margin-left:8px;">${caseItem.bauReadiness || 'Not Set'}</span>
            </div>
            <div class="case-action-group">
                <button class="btn-modern btn-primary" onclick="showAcclimationModal()">🔄 Acclimation Decision</button>
                <button class="btn-modern btn-secondary" onclick="showEditCaseModal()">✏️ Edit Case</button>
                <button class="btn-modern btn-danger" onclick="withdrawCase()">⛔ Withdraw Case</button>
            </div>
        `;
    }

    // Show view
    showView('caseDetail', true);
}

/**
 * Render case stage strip
 */
function renderCaseStageStrip(caseItem) {
    const container = document.getElementById('caseStageStrip');
    if (!container) return;

    const allStatuses = [
        'Preparing for Onboarding',
        'Actively Onboarding',
        'Open Exam Window',
        'Actively Transitioning Business',
        'Transition Complete'
    ];
    const statuses = allStatuses;
    const currentIndex = statuses.indexOf(caseItem.status);
    const isWithdrawn = caseItem.status === 'Withdrawn';

    container.innerHTML = statuses.map((status, idx) => {
        let stateClass = '';
        if (isWithdrawn) {
            stateClass = 'withdrawn';
        } else if (idx < currentIndex) {
            stateClass = 'completed';
        } else if (idx === currentIndex) {
            stateClass = 'active';
        }

        return `
            <div class="case-stage-item ${stateClass}">
                <span class="case-stage-num">${idx + 1}</span>
                <span>${status}</span>
            </div>
        `;
    }).join('');

    if (isWithdrawn) {
        container.innerHTML += `
            <div class="case-stage-item withdrawn active">
                <span class="case-stage-num">✗</span>
                <span>Withdrawn</span>
            </div>
        `;
    }
}

/**
 * Render review status display
 */
function renderCaseReviewStatus(type, status, statusDate, approvalDate = null) {
    const statusEl = document.getElementById(`caseDetail${type}Status`);
    const dateEl = document.getElementById(`caseDetail${type}Date`);

    if (statusEl) {
        statusEl.innerHTML = status ?
            `<span class="review-badge ${caseManager.getReviewStatusBadgeClass(type, status)}">${status}</span>` : '-';
    }
    if (dateEl) {
        dateEl.textContent = statusDate || '-';
    }

    if (type === 'BR' && approvalDate) {
        const approvalEl = document.getElementById('caseDetailBRApprovalDate');
        if (approvalEl) approvalEl.textContent = approvalDate;
    }
}

/**
 * Render case exams
 */
function renderCaseExams(exams) {
    const container = document.getElementById('caseDetailExams');
    if (!container) return;

    if (exams.length === 0) {
        container.innerHTML = '<p style="color:var(--gray-500);padding:16px;">No exams requested</p>';
        return;
    }

    container.innerHTML = exams.map(exam => `
        <div class="exam-card">
            <div class="exam-card-header">
                <span class="exam-card-type">Series ${exam.examType}</span>
                <span class="exam-card-result ${(exam.examResult || 'pending').toLowerCase()}">${exam.examResult || 'Pending'}</span>
            </div>
            <div class="exam-card-details">
                <dt>Window Open</dt><dd>${exam.examWindowOpenDate || '-'}</dd>
                <dt>Exam Date</dt><dd>${exam.examDate || '-'}</dd>
                <dt>Attempt</dt><dd>${exam.attempt || 1}</dd>
                <dt>Details</dt><dd>${exam.details || '-'}</dd>
            </div>
            <div class="exam-card-actions">
                <button class="btn-sm btn-secondary" onclick="showEditExamModal(${exam.id})">Edit</button>
                <button class="btn-sm btn-danger" onclick="deleteExam(${exam.id})">Delete</button>
            </div>
        </div>
    `).join('');
}

/**
 * Render case team members
 */
function renderCaseTeamMembers(members) {
    const container = document.getElementById('caseDetailTeam');
    if (!container) return;

    if (members.length === 0) {
        container.innerHTML = '<p style="color:var(--gray-500);padding:16px;">No team members assigned</p>';
        return;
    }

    container.innerHTML = members.map(member => {
        const user = allUsers.find(u => u.id === member.userId);
        const initials = user ? user.name.split(' ').map(n => n[0]).join('').toUpperCase() : '??';

        return `
            <div class="team-member-card">
                <div class="team-member-avatar">${initials}</div>
                <div class="team-member-info">
                    <div class="team-member-name">${user ? user.name : 'Unknown User'}</div>
                    <div class="team-member-role">${member.role}</div>
                    <div class="team-member-email">${member.email || (user ? user.email : '-')}</div>
                </div>
                <div class="team-member-actions">
                    <button class="btn-sm btn-danger" onclick="removeTeamMember(${member.id})">✗</button>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Get BAU badge class
 */
function getBauBadgeClass(status) {
    if (!status) return 'not-ready';
    if (status.includes('Accepted')) return 'accepted';
    if (status.includes('Denied')) return 'denied';
    if (status.includes('Ready')) return 'ready';
    return 'not-ready';
}

/**
 * Show Create Case Modal
 */
function showCreateCaseModal() {
    const modal = document.getElementById('createCaseModal');

    // Populate opportunity dropdown
    const oppSelect = document.getElementById('newCaseOpportunityId');
    oppSelect.innerHTML = '<option value="">-- Select Opportunity --</option>' +
        allOpportunities.map(o => {
            const advisor = allProspects.find(p => p.id === o.account);
            return `<option value="${o.id}">${o.name} - ${advisor ? advisor.firstName + ' ' + advisor.lastName : 'Unknown'}</option>`;
        }).join('');

    // Populate owner dropdown
    const ownerSelect = document.getElementById('newCaseOwnerId');
    ownerSelect.innerHTML = '<option value="">-- Select Owner --</option>' +
        allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    // Reset form
    document.getElementById('createCaseForm').reset();

    modal.style.display = 'flex';
}

function closeCreateCaseModal() {
    document.getElementById('createCaseModal').style.display = 'none';
}

/**
 * Create case from modal form
 */
async function createCase() {
    const data = {
        subject: document.getElementById('newCaseSubject').value,
        caseType: document.getElementById('newCaseType').value,
        opportunityId: document.getElementById('newCaseOpportunityId').value ? parseInt(document.getElementById('newCaseOpportunityId').value) : null,
        ownerId: document.getElementById('newCaseOwnerId').value ? parseInt(document.getElementById('newCaseOwnerId').value) : null,
        affiliationType: document.getElementById('newCaseAffiliationType').value,
        emailKit: document.getElementById('newCaseEmailKit').value,
        cellPhoneKit: document.getElementById('newCaseCellPhoneKit').value
    };

    // If opportunity selected, get advisor from opportunity
    if (data.opportunityId) {
        const opp = allOpportunities.find(o => o.id === data.opportunityId);
        if (opp) {
            data.accountId = opp.account;
            data.opportunityRecordTypeName = opp.recordType;
        }
    }

    try {
        const caseId = await caseManager.createCase(data);
        await loadAllData();
        closeCreateCaseModal();
        toastManager.success('Case created successfully', 'Case Created');
        viewCaseDetail(caseId);
    } catch (error) {
        toastManager.error('Failed to create case: ' + error.message);
    }
}

/**
 * Create case from opportunity detail view
 */
async function createCaseFromOpportunity() {
    const opp = allOpportunities.find(o => o.id === currentOpportunityId);
    if (!opp) {
        toastManager.error('No opportunity selected');
        return;
    }

    const advisor = allProspects.find(p => p.id === opp.account);

    const data = {
        subject: `Onboarding - ${advisor ? advisor.firstName + ' ' + advisor.lastName : 'Unknown'}`,
        opportunityId: opp.id,
        accountId: opp.account,
        opportunityRecordTypeName: opp.recordType,
        caseType: 'Registered',
        ownerId: opp.ownerId
    };

    try {
        const caseId = await caseManager.createCase(data);
        await loadAllData();
        toastManager.success('Case created from opportunity', 'Case Created');
        viewCaseDetail(caseId);
    } catch (error) {
        toastManager.error('Failed to create case: ' + error.message);
    }
}

/**
 * Show Edit Case Modal
 */
async function showEditCaseModal() {
    if (!currentCaseId) return;

    const caseItem = await caseManager.getCase(currentCaseId);
    const modal = document.getElementById('editCaseModal');

    // Populate form (with null checks for missing fields)
    const setFieldValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.value = value || '';
        else console.warn(`Edit case field not found: ${id}`);
    };

    setFieldValue('editCaseSubject', caseItem.subject);
    setFieldValue('editCaseType', caseItem.caseType);
    setFieldValue('editCaseStatus', caseItem.status);
    setFieldValue('editCaseAffiliationType', caseItem.affiliationType);
    setFieldValue('editCasePreferredName', caseItem.preferredName);
    setFieldValue('editCaseEmailKit', caseItem.emailKit);
    setFieldValue('editCaseCellPhoneKit', caseItem.cellPhoneKit);
    setFieldValue('editCaseHomeAddress', caseItem.homeAddress);
    setFieldValue('editCaseHireDate', caseItem.dateOfHireAffiliation);
    setFieldValue('editCaseTATDate', caseItem.targetTATDate);
    setFieldValue('editCaseBRStatus', caseItem.backgroundReviewStatus);
    setFieldValue('editCaseOBAStatus', caseItem.obaReviewStatus);
    setFieldValue('editCaseMRRStatus', caseItem.mrrStatus);
    setFieldValue('editCaseU4Status', caseItem.formU4Status);

    // Populate owner dropdown (if field exists)
    const ownerSelect = document.getElementById('editCaseOwnerId');
    if (ownerSelect) {
        ownerSelect.innerHTML = '<option value="">-- Select Owner --</option>' +
            allUsers.map(u => `<option value="${u.id}" ${u.id === caseItem.ownerId ? 'selected' : ''}>${u.name}</option>`).join('');
    } else {
        console.warn('Edit case field not found: editCaseOwnerId');
    }

    modal.style.display = 'flex';
    modal.classList.add('active');  // Add active class for CSS animation
}

function closeEditCaseModal() {
    const modal = document.getElementById('editCaseModal');
    modal.classList.remove('active');  // Remove active class for CSS animation
    setTimeout(() => {
        modal.style.display = 'none';
    }, 300);  // Wait for fade-out animation
}

/**
 * Save case edits
 */
async function saveCaseEdits() {
    if (!currentCaseId) return;

    // Helper to safely get field value
    const getFieldValue = (id) => {
        const el = document.getElementById(id);
        return el ? el.value : '';
    };

    const updates = {
        subject: getFieldValue('editCaseSubject'),
        caseType: getFieldValue('editCaseType'),
        status: getFieldValue('editCaseStatus'),
        ownerId: getFieldValue('editCaseOwnerId') ? parseInt(getFieldValue('editCaseOwnerId')) : null,
        affiliationType: getFieldValue('editCaseAffiliationType'),
        preferredName: getFieldValue('editCasePreferredName'),
        emailKit: getFieldValue('editCaseEmailKit'),
        cellPhoneKit: getFieldValue('editCaseCellPhoneKit'),
        homeAddress: getFieldValue('editCaseHomeAddress'),
        dateOfHireAffiliation: getFieldValue('editCaseHireDate'),
        targetTATDate: getFieldValue('editCaseTATDate'),
        backgroundReviewStatus: getFieldValue('editCaseBRStatus'),
        obaReviewStatus: getFieldValue('editCaseOBAStatus'),
        mrrStatus: getFieldValue('editCaseMRRStatus'),
        formU4Status: getFieldValue('editCaseU4Status')
    };

    try {
        await caseManager.updateCase(currentCaseId, updates);
        await loadAllData();
        closeEditCaseModal();
        toastManager.success('Case updated successfully', 'Case Updated');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to update case: ' + error.message);
    }
}

/**
 * Show Add Exam Modal
 */
function showAddExamModal() {
    if (!currentCaseId) return;
    document.getElementById('addExamForm').reset();
    document.getElementById('addExamModal').style.display = 'flex';
}

function closeAddExamModal() {
    document.getElementById('addExamModal').style.display = 'none';
}

/**
 * Add Exam to Case
 */
async function addExam() {
    if (!currentCaseId) return;

    const data = {
        examType: document.getElementById('newExamType').value,
        examWindowOpenDate: document.getElementById('newExamWindowDate').value,
        examDate: document.getElementById('newExamDate').value,
        examResult: document.getElementById('newExamResult').value,
        details: document.getElementById('newExamDetails').value
    };

    try {
        await caseManager.createExam(currentCaseId, data);
        await loadAllData();
        closeAddExamModal();
        toastManager.success('Exam added successfully', 'Exam Added');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to add exam: ' + error.message);
    }
}

/**
 * Delete Exam
 */
async function deleteExam(examId) {
    if (!confirm('Are you sure you want to delete this exam?')) return;

    try {
        await caseManager.deleteExam(examId);
        await loadAllData();
        toastManager.success('Exam deleted', 'Exam Deleted');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to delete exam: ' + error.message);
    }
}

/**
 * Show Add Team Member Modal
 */
function showAddTeamMemberModal() {
    if (!currentCaseId) return;

    const userSelect = document.getElementById('newTeamMemberUserId');
    userSelect.innerHTML = '<option value="">-- Select User --</option>' +
        allUsers.map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    document.getElementById('addTeamMemberForm').reset();
    document.getElementById('addTeamMemberModal').style.display = 'flex';
}

function closeAddTeamMemberModal() {
    document.getElementById('addTeamMemberModal').style.display = 'none';
}

/**
 * Add Team Member to Case
 */
async function addTeamMember() {
    if (!currentCaseId) return;

    const userId = document.getElementById('newTeamMemberUserId').value;
    const role = document.getElementById('newTeamMemberRole').value;

    if (!userId || !role) {
        toastManager.error('Please select a user and role');
        return;
    }

    try {
        await caseManager.addTeamMember(currentCaseId, parseInt(userId), role);
        await loadAllData();
        closeAddTeamMemberModal();
        toastManager.success('Team member added', 'Team Updated');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to add team member: ' + error.message);
    }
}

/**
 * Remove Team Member
 */
async function removeTeamMember(memberId) {
    if (!confirm('Remove this team member?')) return;

    try {
        await caseManager.removeTeamMember(memberId);
        await loadAllData();
        toastManager.success('Team member removed', 'Team Updated');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to remove team member: ' + error.message);
    }
}

/**
 * Show Acclimation Decision Modal
 */
function showAcclimationModal() {
    if (!currentCaseId) return;
    document.getElementById('acclimationModal').style.display = 'flex';
}

function closeAcclimationModal() {
    document.getElementById('acclimationModal').style.display = 'none';
}

/**
 * Handle Acclimation Decision
 */
async function handleAcclimationDecision(accept) {
    if (!currentCaseId) return;

    try {
        await caseManager.decideAcclimation(currentCaseId, accept);
        await loadAllData();
        closeAcclimationModal();
        toastManager.success(accept ? 'Case accepted for Acclimation' : 'Case denied for Acclimation', 'Acclimation Updated');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to update acclimation: ' + error.message);
    }
}

/**
 * Withdraw Case
 */
async function withdrawCase() {
    if (!currentCaseId) return;
    if (!confirm('Are you sure you want to withdraw this case?')) return;

    try {
        await caseManager.updateCase(currentCaseId, { status: 'Withdrawn' });
        await loadAllData();
        toastManager.success('Case withdrawn', 'Case Withdrawn');
        viewCaseDetail(currentCaseId);
    } catch (error) {
        toastManager.error('Failed to withdraw case: ' + error.message);
    }
}

/**
 * Delete Case
 */
async function deleteCase() {
    if (!currentCaseId) return;
    if (!confirm('Are you sure you want to permanently delete this case?')) return;

    try {
        await caseManager.deleteCase(currentCaseId);
        await loadAllData();
        toastManager.success('Case deleted', 'Case Deleted');
        showView('cases');
    } catch (error) {
        toastManager.error('Failed to delete case: ' + error.message);
    }
}

/**
 * Render linked cases in opportunity detail
 */
function renderOppLinkedCases(opportunityId) {
    const container = document.getElementById('oppLinkedCasesContent');
    if (!container) return;

    const linkedCases = allCases.filter(c => c.opportunityId === opportunityId);

    if (linkedCases.length === 0) {
        container.innerHTML = '<p style="padding:16px;color:var(--gray-500);">No linked cases</p>';
        return;
    }

    container.innerHTML = linkedCases.map(c => `
        <div class="linked-case-card" onclick="viewCaseDetail(${c.id})" style="margin:8px 16px;">
            <div class="linked-case-info">
                <span class="linked-case-number">${c.caseNumber}</span>
                <span class="linked-case-status">${c.status}</span>
            </div>
            <span class="case-status-badge ${caseManager.getStatusBadgeClass(c.status)}">${c.caseType}</span>
        </div>
    `).join('');
}

// Initialize on load
document.addEventListener('DOMContentLoaded', initApp);
