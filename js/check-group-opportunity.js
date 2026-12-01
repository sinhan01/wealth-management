/**
 * Console Helper: Check Group Opportunity Structure
 * Run this in your browser console to see why borrowers weren't created
 */

async function checkGroupOpportunity(opportunityManager, groupOpportunityId) {
    console.log('=== Checking Group Opportunity Structure ===\n');

    try {
        // Get the Group Opportunity
        const groupOpp = await opportunityManager.getOpportunity(groupOpportunityId);

        if (!groupOpp) {
            console.error(`❌ Group Opportunity ${groupOpportunityId} not found!`);
            return;
        }

        console.log('✓ Found Group Opportunity:');
        console.log(`  Name: ${groupOpp.name}`);
        console.log(`  ID: ${groupOpp.id}`);
        console.log(`  Record Type: ${groupOpp.recordType}`);
        console.log(`  Stage: ${groupOpp.stageName}`);
        console.log('');

        // Get child opportunities
        console.log('Checking for child opportunities...');
        const childOpps = await opportunityManager.getChildOpportunities(groupOpportunityId);

        console.log(`Found: ${childOpps.length} child opportunities\n`);

        if (childOpps.length === 0) {
            console.error('❌ ISSUE: No child opportunities found!');
            console.error('');
            console.error('The Group Opportunity has no child opportunities linked to it.');
            console.error('');
            console.error('To fix this, you need to:');
            console.error('1. Create individual opportunities for each Prospect');
            console.error('2. Link them to this Group Opportunity by setting:');
            console.error(`   parentGroupOpportunity = ${groupOpportunityId}`);
            console.error('');
            console.error('Example:');
            console.log('');
            console.log('await opportunityManager.createOpportunity({');
            console.log('    recordType: "AR",');
            console.log('    accountId: advisorAccountId,');
            console.log(`    parentGroupOpportunity: ${groupOpportunityId},`);
            console.log('    stageName: "1 - Discovery"');
            console.log('});');
            return { issue: 'NO_CHILD_OPPORTUNITIES', childCount: 0 };
        }

        // Check each child opportunity
        console.log('Child Opportunities Detail:\n');
        let withAccounts = 0;
        let withoutAccounts = 0;

        for (let i = 0; i < childOpps.length; i++) {
            const child = childOpps[i];
            console.log(`${i + 1}. ${child.name || 'Unnamed'}`);
            console.log(`   ID: ${child.id}`);
            console.log(`   Record Type: ${child.recordType}`);
            console.log(`   Account: ${child.account || '❌ NOT SET'}`);

            if (child.account) {
                withAccounts++;
                // Try to get the account
                const account = await opportunityManager.getAccount(child.account);
                if (account) {
                    console.log(`   ✓ Account exists: ${account.firstName} ${account.lastName}`);
                } else {
                    console.log(`   ⚠️ Account ID exists but account not found in database!`);
                }
            } else {
                withoutAccounts++;
                console.log(`   ❌ No account linked!`);
            }
            console.log('');
        }

        // Summary
        console.log('=== Summary ===');
        console.log(`Total child opportunities: ${childOpps.length}`);
        console.log(`With accounts: ${withAccounts}`);
        console.log(`Without accounts: ${withoutAccounts}`);
        console.log('');

        if (withoutAccounts > 0) {
            console.error('❌ ISSUE: Some child opportunities have no account linked!');
            console.error('');
            console.error('Each child opportunity needs an account (Prospect) linked to it.');
            console.error('');
            console.error('To fix this, update each child opportunity:');
            console.log('');
            childOpps.forEach((child, i) => {
                if (!child.account) {
                    console.log(`// Fix child opportunity: ${child.name}`);
                    console.log(`const child${i + 1} = await opportunityManager.getOpportunity('${child.id}');`);
                    console.log(`child${i + 1}.account = advisorAccountId; // Set the Prospect account ID`);
                    console.log(`await database.update('opportunities', child${i + 1});`);
                    console.log('');
                }
            });
            return { issue: 'MISSING_ACCOUNTS', childCount: childOpps.length, withAccounts, withoutAccounts };
        }

        console.log('✓ Everything looks good!');
        console.log('  All child opportunities have accounts linked.');
        console.log('');
        console.log('If borrowers still weren\'t created, check:');
        console.log('1. Console logs during loan creation');
        console.log('2. Any JavaScript errors');

        return {
            issue: 'NONE',
            childCount: childOpps.length,
            withAccounts,
            withoutAccounts,
            childOpportunities: childOpps
        };

    } catch (error) {
        console.error('❌ Error checking group opportunity:', error);
        console.error(error.stack);
        return { error: error.message };
    }
}

// Quick check by Group Opportunity name
async function checkGroupOpportunityByName(opportunityManager, groupName) {
    const opportunities = await opportunityManager.getAllOpportunities();
    const groupOpp = opportunities.find(o =>
        o.recordType === 'AR Group' &&
        o.name.toLowerCase().includes(groupName.toLowerCase())
    );

    if (!groupOpp) {
        console.error(`❌ No group opportunity found matching "${groupName}"`);
        console.log('Available group opportunities:');
        opportunities
            .filter(o => o.recordType === 'AR Group')
            .forEach(o => console.log(`  - ${o.name} (ID: ${o.id})`));
        return;
    }

    return await checkGroupOpportunity(opportunityManager, groupOpp.id);
}

// Quick check by loan name
async function checkGroupOpportunityByLoan(loanManager, opportunityManager, loanName) {
    const loans = await loanManager.getAllLoans();
    const loan = loans.find(l => l.name === loanName);

    if (!loan) {
        console.error(`❌ Loan ${loanName} not found`);
        return;
    }

    if (loan.loanType !== 'ARGroup') {
        console.error(`❌ Loan ${loanName} is not a group loan (type: ${loan.loanType})`);
        return;
    }

    if (!loan.opportunityId) {
        console.error(`❌ Loan ${loanName} has no opportunityId`);
        return;
    }

    return await checkGroupOpportunity(opportunityManager, loan.opportunityId);
}

// Export for browser console use
if (typeof window !== 'undefined') {
    window.checkGroupOpportunity = checkGroupOpportunity;
    window.checkGroupOpportunityByName = checkGroupOpportunityByName;
    window.checkGroupOpportunityByLoan = checkGroupOpportunityByLoan;
}
