/**
 * IndexedDB Database Layer
 * Manages all data storage for the Wealth Advisor Recruitment application
 * Version: 5 (2026-11-29) - Added cases, examsRequested, caseTeamMembers, caseContactRoles stores
 * Version: 6 (2026-12-03) - Added accountRelationships store (BD For / Prior Firm history)
 *
 * After-write hooks: other modules register `db.onAfterWrite(store, fn)` to run
 * domain rules after a record is inserted or updated (the equivalent of the
 * original record-triggered automation). `fn` receives { op, record, old }.
 * Hooks never break the write itself: errors are logged and swallowed.
 * `db.withHooksSuspended(fn)` runs bulk work without firing hooks (the
 * blueprints' suppression flag, e.g. during distribution or test-data seeding).
 */

class Database {
    constructor() {
        this.dbName = 'WealthAdvisorRecruitmentDB';
        this.version = 6; // v6: accountRelationships store
        this.db = null;
        this.hooks = {};          // storeName -> [fn]
        this.hooksSuspended = 0;  // > 0 while suppressed
    }

    /**
     * Register a hook that runs after a record in `storeName` is added or updated.
     */
    onAfterWrite(storeName, fn) {
        (this.hooks[storeName] = this.hooks[storeName] || []).push(fn);
    }

    hasHooks(storeName) {
        return this.hooksSuspended === 0 && !!(this.hooks[storeName] && this.hooks[storeName].length);
    }

    /**
     * Run `fn` with hooks suppressed (nesting-safe).
     */
    async withHooksSuspended(fn) {
        this.hooksSuspended++;
        try {
            return await fn();
        } finally {
            this.hooksSuspended--;
        }
    }

    async _runHooks(storeName, event) {
        for (const fn of this.hooks[storeName] || []) {
            try {
                await fn(event);
            } catch (e) {
                console.error(`After-write hook on "${storeName}" failed:`, e);
            }
        }
    }

    /**
     * Initialize the database and create object stores
     */
    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.version);

            request.onerror = () => reject(request.error);

            // Another open connection (e.g. a second tab on an older version) is
            // blocking the upgrade. Surface it instead of hanging forever.
            request.onblocked = () => {
                reject(new Error('Database upgrade blocked — close other tabs running this app and reload.'));
            };

            request.onsuccess = () => {
                this.db = request.result;
                // If another tab later triggers a version upgrade, release our
                // connection so the upgrade can proceed instead of blocking it.
                this.db.onversionchange = () => {
                    this.db.close();
                    console.warn('Database connection closed for a version upgrade in another tab. Reload this page.');
                };
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Campaigns Store
                if (!db.objectStoreNames.contains('campaigns')) {
                    const campaignStore = db.createObjectStore('campaigns', { keyPath: 'id', autoIncrement: true });
                    campaignStore.createIndex('name', 'name', { unique: false });
                    campaignStore.createIndex('recordType', 'recordType', { unique: false });
                    campaignStore.createIndex('status', 'status', { unique: false });
                    campaignStore.createIndex('parentId', 'parentId', { unique: false });
                }

                // Campaign Members Store
                if (!db.objectStoreNames.contains('campaignMembers')) {
                    const memberStore = db.createObjectStore('campaignMembers', { keyPath: 'id', autoIncrement: true });
                    memberStore.createIndex('campaignId', 'campaignId', { unique: false });
                    memberStore.createIndex('personAccountId', 'personAccountId', { unique: false });
                    memberStore.createIndex('status', 'status', { unique: false });
                    memberStore.createIndex('leadId', 'leadId', { unique: false });
                }

                // Person Accounts Store
                if (!db.objectStoreNames.contains('personAccounts')) {
                    const personStore = db.createObjectStore('personAccounts', { keyPath: 'id', autoIncrement: true });
                    personStore.createIndex('crd', 'crd', { unique: true });
                    personStore.createIndex('email', 'email', { unique: false });
                    personStore.createIndex('phone', 'phone', { unique: false });
                    personStore.createIndex('zip', 'zip', { unique: false });
                }

                // Leads Store
                if (!db.objectStoreNames.contains('leads')) {
                    const leadStore = db.createObjectStore('leads', { keyPath: 'id', autoIncrement: true });
                    leadStore.createIndex('relatedAccountId', 'relatedAccountId', { unique: false });
                    leadStore.createIndex('leadStatus', 'leadStatus', { unique: false });
                    leadStore.createIndex('campaignId', 'campaignId', { unique: false });
                    leadStore.createIndex('ownerId', 'ownerId', { unique: false });
                }

                // Territories Store
                if (!db.objectStoreNames.contains('territories')) {
                    const territoryStore = db.createObjectStore('territories', { keyPath: 'id', autoIncrement: true });
                    territoryStore.createIndex('type', 'type', { unique: false });
                    territoryStore.createIndex('code', 'code', { unique: false });
                }

                // Territory Members Store
                if (!db.objectStoreNames.contains('territoryMembers')) {
                    const territoryMemberStore = db.createObjectStore('territoryMembers', { keyPath: 'id', autoIncrement: true });
                    territoryMemberStore.createIndex('territoryId', 'territoryId', { unique: false });
                    territoryMemberStore.createIndex('userId', 'userId', { unique: false });
                }

                // Users Store (recruiters/owners)
                if (!db.objectStoreNames.contains('users')) {
                    const userStore = db.createObjectStore('users', { keyPath: 'id', autoIncrement: true });
                    userStore.createIndex('email', 'email', { unique: true });
                    userStore.createIndex('role', 'role', { unique: false });
                }

                // Referrals Store (Blueprint §5.1)
                if (!db.objectStoreNames.contains('referrals')) {
                    const referralStore = db.createObjectStore('referrals', { keyPath: 'id', autoIncrement: true });
                    referralStore.createIndex('recordType', 'recordType', { unique: false }); // ORF, Advisor, Internal
                    referralStore.createIndex('referralStatus', 'referralStatus', { unique: false }); // Open, Assigned, Closed-Qualified, Closed-Unqualified
                    referralStore.createIndex('accountName', 'accountName', { unique: false }); // Referred Person ID
                    referralStore.createIndex('referringAdvisor', 'referringAdvisor', { unique: false });
                    referralStore.createIndex('leadId', 'leadId', { unique: false });
                    referralStore.createIndex('opportunityId', 'opportunityId', { unique: false });
                }

                // Opportunities Store (Blueprint §5.3)
                if (!db.objectStoreNames.contains('opportunities')) {
                    const opportunityStore = db.createObjectStore('opportunities', { keyPath: 'id', autoIncrement: true });
                    opportunityStore.createIndex('account', 'account', { unique: false }); // Related Person/Firm
                    opportunityStore.createIndex('stageName', 'stageName', { unique: false });
                    opportunityStore.createIndex('recordType', 'recordType', { unique: false }); // AR, ISAR, DISAR, IS
                    opportunityStore.createIndex('leadId', 'leadId', { unique: false }); // Back-link to Lead
                    opportunityStore.createIndex('referralNumber', 'referralNumber', { unique: false });
                    opportunityStore.createIndex('ownerId', 'ownerId', { unique: false });
                }

                // Activities Store (Tasks, Calls, Emails, Meetings, Notes)
                // Net-new: not a blueprint entity, but powers the meeting-check (§12.4)
                // and activity roll-over (§12.5) that the blueprint assumes exist.
                if (!db.objectStoreNames.contains('activities')) {
                    const activityStore = db.createObjectStore('activities', { keyPath: 'id', autoIncrement: true });
                    activityStore.createIndex('relatedType', 'relatedType', { unique: false }); // lead | referral | opportunity
                    activityStore.createIndex('relatedId', 'relatedId', { unique: false });
                    activityStore.createIndex('activityType', 'activityType', { unique: false }); // Call, Email, Meeting, Note, Task
                    activityStore.createIndex('status', 'status', { unique: false }); // Open | Completed (tasks)
                    activityStore.createIndex('ownerId', 'ownerId', { unique: false });
                }

                // Loans Store (Loan Management Blueprint)
                if (!db.objectStoreNames.contains('loans')) {
                    const loanStore = db.createObjectStore('loans', { keyPath: 'id', autoIncrement: true });
                    loanStore.createIndex('name', 'name', { unique: true });
                    loanStore.createIndex('loanSubtype', 'loanSubtype', { unique: false }); // AR, ISAR, DISAR, IS
                    loanStore.createIndex('status', 'status', { unique: false });
                    loanStore.createIndex('advisorId', 'advisorId', { unique: false });
                    loanStore.createIndex('opportunityId', 'opportunityId', { unique: false });
                    loanStore.createIndex('parentLoanId', 'parentLoanId', { unique: false }); // For distros and backends
                    loanStore.createIndex('ownerId', 'ownerId', { unique: false });
                }

                // Offers Store (Loan Offers)
                if (!db.objectStoreNames.contains('offers')) {
                    const offerStore = db.createObjectStore('offers', { keyPath: 'id', autoIncrement: true });
                    offerStore.createIndex('name', 'name', { unique: true });
                    offerStore.createIndex('loanId', 'loanId', { unique: false });
                    offerStore.createIndex('status', 'status', { unique: false });
                    offerStore.createIndex('offerType', 'offerType', { unique: false }); // Upfront, Backend, WorkingCapital
                }

                // Borrowers Store (Group Loan Borrowers)
                if (!db.objectStoreNames.contains('borrowers')) {
                    const borrowerStore = db.createObjectStore('borrowers', { keyPath: 'id', autoIncrement: true });
                    borrowerStore.createIndex('loanId', 'loanId', { unique: false });
                    borrowerStore.createIndex('advisorId', 'advisorId', { unique: false });
                }

                // Cases Store (Onboarding Case Management Blueprint)
                if (!db.objectStoreNames.contains('cases')) {
                    const caseStore = db.createObjectStore('cases', { keyPath: 'id', autoIncrement: true });
                    caseStore.createIndex('caseNumber', 'caseNumber', { unique: true });
                    caseStore.createIndex('status', 'status', { unique: false });
                    caseStore.createIndex('caseType', 'caseType', { unique: false }); // Registered, To Be Registered, Non-Registered
                    caseStore.createIndex('opportunityId', 'opportunityId', { unique: false });
                    caseStore.createIndex('accountId', 'accountId', { unique: false });
                    caseStore.createIndex('ownerId', 'ownerId', { unique: false });
                }

                // Exams Requested Store (Child of Case)
                if (!db.objectStoreNames.contains('examsRequested')) {
                    const examStore = db.createObjectStore('examsRequested', { keyPath: 'id', autoIncrement: true });
                    examStore.createIndex('caseId', 'caseId', { unique: false });
                    examStore.createIndex('examType', 'examType', { unique: false });
                    examStore.createIndex('examResult', 'examResult', { unique: false });
                }

                // Case Team Members Store
                if (!db.objectStoreNames.contains('caseTeamMembers')) {
                    const teamStore = db.createObjectStore('caseTeamMembers', { keyPath: 'id', autoIncrement: true });
                    teamStore.createIndex('caseId', 'caseId', { unique: false });
                    teamStore.createIndex('userId', 'userId', { unique: false });
                    teamStore.createIndex('role', 'role', { unique: false });
                }

                // Case Contact Roles Store
                if (!db.objectStoreNames.contains('caseContactRoles')) {
                    const contactRoleStore = db.createObjectStore('caseContactRoles', { keyPath: 'id', autoIncrement: true });
                    contactRoleStore.createIndex('caseId', 'caseId', { unique: false });
                    contactRoleStore.createIndex('contactId', 'contactId', { unique: false });
                    contactRoleStore.createIndex('role', 'role', { unique: false });
                }

                // Account–Account Relationships (Opportunity blueprint §5.6 "ARC"):
                // BD For / Prior Firm history between an advisor and a firm (§15.1)
                if (!db.objectStoreNames.contains('accountRelationships')) {
                    const relStore = db.createObjectStore('accountRelationships', { keyPath: 'id', autoIncrement: true });
                    relStore.createIndex('accountId', 'accountId', { unique: false });
                    relStore.createIndex('role', 'role', { unique: false });
                }
            };
        });
    }

    /**
     * Generic method to add a record
     */
    async add(storeName, data) {
        const id = await new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.add(data);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        if (this.hasHooks(storeName)) {
            await this._runHooks(storeName, { op: 'insert', record: { ...data, id }, old: null });
        }
        return id;
    }

    /**
     * Generic method to get a record by ID
     */
    async get(storeName, id) {
        return new Promise((resolve, reject) => {
            // Check if id is null or undefined
            if (id === null || id === undefined) {
                reject(new Error(`Cannot get from ${storeName}: No key specified`));
                return;
            }

            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(id);

            request.onsuccess = () => {
                const result = request.result;
                // Add the key as 'id' property if the result exists and doesn't have it
                if (result && !result.hasOwnProperty('id')) {
                    result.id = id;
                }
                resolve(result);
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Generic method to get all records
     */
    async getAll(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.openCursor();
            const results = [];

            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    const record = cursor.value;
                    // Add the key as 'id' property if it doesn't have it
                    if (!record.hasOwnProperty('id')) {
                        record.id = cursor.key;
                    }
                    results.push(record);
                    cursor.continue();
                } else {
                    // No more results
                    resolve(results);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Generic method to update a record
     */
    async update(storeName, data) {
        const withHooks = this.hasHooks(storeName) && data && data.id != null;
        const old = withHooks ? await this.get(storeName, data.id).catch(() => null) : null;

        const result = await new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.put(data);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        if (withHooks) {
            await this._runHooks(storeName, { op: old ? 'update' : 'insert', record: { ...data }, old });
        }
        return result;
    }

    /**
     * Generic method to delete a record
     */
    async delete(storeName, id) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Query records by index
     */
    async getByIndex(storeName, indexName, value) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const index = store.index(indexName);
            const request = index.openCursor(value);
            const results = [];

            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    const record = cursor.value;
                    // Add the key as 'id' property if it doesn't have it
                    if (!record.hasOwnProperty('id')) {
                        record.id = cursor.primaryKey;
                    }
                    results.push(record);
                    cursor.continue();
                } else {
                    // No more results
                    resolve(results);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Clear all data from a store
     */
    async clearStore(storeName) {
        // Check if store exists first
        if (!this.db.objectStoreNames.contains(storeName)) {
            console.warn(`Store "${storeName}" does not exist, skipping`);
            return;
        }

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.clear();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
}

// Global database instance
const db = new Database();
