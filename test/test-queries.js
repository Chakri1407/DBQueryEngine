// Test Queries and Performance Benchmarks
// Run with: node test/test-queries.js

const { Pool } = require('pg');
const fs = require('fs').promises;
require('dotenv').config();

class QueryTester {
    constructor() {
        this.pool = new Pool({
            user: process.env.DB_USER,
            host: process.env.DB_HOST,
            database: process.env.DB_NAME,
            password: process.env.DB_PASSWORD,
            port: process.env.DB_PORT,
            max: 20,
        });
    }

    async runTest(testName, queryFunction, iterations = 5) {
        console.log(`\n🧪 Testing: ${testName}`);
        console.log('─'.repeat(50));
        
        const times = [];
        const results = [];
        
        for (let i = 0; i < iterations; i++) {
            const startTime = Date.now();
            const result = await queryFunction();
            const executionTime = Date.now() - startTime;
            
            times.push(executionTime);
            results.push(result);
            
            console.log(`Run ${i + 1}: ${executionTime}ms (${result.rowCount} rows)`);
        }
        
        const avgTime = times.reduce((a, b) => a + b) / times.length;
        const minTime = Math.min(...times);
        const maxTime = Math.max(...times);
        const stdDev = Math.sqrt(times.reduce((sum, time) => sum + Math.pow(time - avgTime, 2), 0) / times.length);
        
        console.log(`\n📊 Performance Summary:`);
        console.log(`Average: ${avgTime.toFixed(2)}ms`);
        console.log(`Min: ${minTime}ms`);
        console.log(`Max: ${maxTime}ms`);
        console.log(`Std Dev: ${stdDev.toFixed(2)}ms`);
        console.log(`Rows: ${results[0].rowCount}`);
        
        return {
            testName,
            avgTime,
            minTime,
            maxTime,
            stdDev,
            rowCount: results[0].rowCount
        };
    }

    // Test 1: Basic Cross Join Performance
    async testBasicCrossJoin() {
        return await this.pool.query(`
            SELECT COUNT(*) as total_combinations
            FROM users u
            CROSS JOIN products p
        `);
    }

    // Test 2: Filtered Cross Join (Recommendations)
    async testFilteredCrossJoin() {
        return await this.pool.query(`
            SELECT 
                u.id as user_id,
                u.name as user_name,
                p.id as product_id,
                p.name as product_name,
                p.price
            FROM users u
            CROSS JOIN products p
            WHERE NOT EXISTS (
                SELECT 1 FROM orders o 
                WHERE o.user_id = u.id AND o.product_id = p.id
            )
            AND p.price BETWEEN 50 AND 1500
            ORDER BY u.id, p.price DESC
            LIMIT 100
        `);
    }

    // Test 3: Complex Aggregation with GROUP BY and HAVING
    async testComplexAggregation() {
        return await this.pool.query(`
            SELECT 
                u.id,
                u.name,
                u.email,
                COUNT(o.id) as total_orders,
                SUM(o.total_amount) as total_spent,
                AVG(o.total_amount) as avg_order_value,
                MIN(o.order_date) as first_order,
                MAX(o.order_date) as last_order
            FROM users u
            INNER JOIN orders o ON u.id = o.user_id
            GROUP BY u.id, u.name, u.email
            HAVING SUM(o.total_amount) > 500
            ORDER BY total_spent DESC
        `);
    }

    // Test 4: Complex JOIN with Subqueries and Window Functions
    async testComplexJoinWithWindowFunctions() {
        return await this.pool.query(`
            WITH user_product_rankings AS (
                SELECT 
                    u.id as user_id,
                    u.name as user_name,
                    p.id as product_id,
                    p.name as product_name,
                    p.category,
                    p.price,
                    SUM(o.quantity) as total_quantity,
                    SUM(o.total_amount) as total_spent,
                    ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY SUM(o.quantity) DESC) as quantity_rank,
                    ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY SUM(o.total_amount) DESC) as spending_rank,
                    DENSE_RANK() OVER (ORDER BY SUM(o.total_amount) DESC) as global_spending_rank
                FROM users u
                JOIN orders o ON u.id = o.user_id
                JOIN products p ON o.product_id = p.id
                GROUP BY u.id, u.name, p.id, p.name, p.category, p.price
            )
            SELECT 
                user_id,
                user_name,
                product_id,
                product_name,
                category,
                price,
                total_quantity,
                total_spent,
                quantity_rank,
                spending_rank,
                global_spending_rank
            FROM user_product_rankings
            WHERE quantity_rank <= 3 OR spending_rank <= 3
            ORDER BY user_id, quantity_rank
        `);
    }

    // Test 5: Recursive CTE (Common Table Expression)
    async testRecursiveCTE() {
        return await this.pool.query(`
            WITH RECURSIVE user_hierarchy AS (
                -- Base case: users with high spending (>= 1000)
                SELECT 
                    id,
                    name,
                    email,
                    1 as level,
                    CAST(name AS TEXT) as path
                FROM users
                WHERE id IN (
                    SELECT user_id 
                    FROM orders 
                    GROUP BY user_id 
                    HAVING SUM(total_amount) >= 1000
                )
                
                UNION ALL
                
                -- Recursive case: find related users (same first letter of name)
                SELECT 
                    u.id,
                    u.name,
                    u.email,
                    uh.level + 1,
                    uh.path || ' -> ' || u.name
                FROM users u
                INNER JOIN user_hierarchy uh ON 
                    LEFT(u.name, 1) = LEFT(uh.name, 1)
                    AND u.id != uh.id
                    AND uh.level < 3
                WHERE NOT EXISTS (
                    SELECT 1 FROM user_hierarchy uh2 WHERE uh2.id = u.id
                )
            )
            SELECT DISTINCT id, name, email, level, path
            FROM user_hierarchy
            ORDER BY level, name
        `);
    }

    // Test 6: Complex JSON Aggregation (PostgreSQL specific)
    async testJSONAggregation() {
        return await this.pool.query(`
            SELECT 
                u.id,
                u.name,
                u.email,
                JSON_AGG(
                    JSON_BUILD_OBJECT(
                        'product_id', p.id,
                        'product_name', p.name,
                        'category', p.category,
                        'quantity', o.quantity,
                        'total_amount', o.total_amount,
                        'order_date', o.order_date
                    ) ORDER BY o.order_date DESC
                ) as order_history,
                COUNT(o.id) as total_orders,
                SUM(o.total_amount) as total_spent
            FROM users u
            LEFT JOIN orders o ON u.id = o.user_id
            LEFT JOIN products p ON o.product_id = p.id
            GROUP BY u.id, u.name, u.email
            ORDER BY total_spent DESC NULLS LAST
        `);
    }

    // Test 7: Full-Text Search Simulation
    async testFullTextSearch() {
        return await this.pool.query(`
            SELECT 
                p.id,
                p.name,
                p.category,
                p.price,
                COUNT(o.id) as popularity_score,
                CASE 
                    WHEN p.name ILIKE '%laptop%' THEN 'High Tech'
                    WHEN p.name ILIKE '%coffee%' THEN 'Lifestyle'
                    WHEN p.name ILIKE '%book%' THEN 'Education'
                    ELSE 'General'
                END as search_category
            FROM products p
            LEFT JOIN orders o ON p.id = o.product_id
            WHERE p.name ILIKE '%pro%' 
               OR p.name ILIKE '%smart%'
               OR p.category ILIKE '%elect%'
            GROUP BY p.id, p.name, p.category, p.price
            ORDER BY popularity_score DESC, p.price DESC
        `);
    }

    // Test 8: Performance with Different Index Strategies
    async testWithoutIndexes() {
        // Drop indexes temporarily
        await this.pool.query('DROP INDEX IF EXISTS idx_orders_user_id');
        await this.pool.query('DROP INDEX IF EXISTS idx_orders_product_id');
        
        const result = await this.testFilteredCrossJoin();
        
        // Recreate indexes
        await this.pool.query('CREATE INDEX idx_orders_user_id ON orders(user_id)');
        await this.pool.query('CREATE INDEX idx_orders_product_id ON orders(product_id)');
        
        return result;
    }

    // Transaction Performance Test
    async testTransactionPerformance() {
        const client = await this.pool.connect();
        
        try {
            await client.query('BEGIN');
            
            // Simulate multiple operations in a transaction
            const operations = [
                client.query('SELECT COUNT(*) FROM users'),
                client.query('SELECT COUNT(*) FROM products'),
                client.query('SELECT COUNT(*) FROM orders'),
                client.query(`
                    SELECT u.name, SUM(o.total_amount) as total
                    FROM users u
                    JOIN orders o ON u.id = o.user_id
                    GROUP BY u.id, u.name
                    ORDER BY total DESC
                    LIMIT 5
                `)
            ];
            
            await Promise.all(operations);
            await client.query('COMMIT');
            
            return { rowCount: 1 }; // Dummy return for consistency
            
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // Main test runner
    async runAllTests() {
        console.log('🚀 Starting Database Query Performance Tests');
        console.log('═'.repeat(60));
        
        const testResults = [];
        
        try {
            // Test database connection
            await this.pool.query('SELECT NOW()');
            console.log('✅ Database connection successful');
            
            // Run all tests
            const tests = [
                { name: 'Basic Cross Join Count', fn: () => this.testBasicCrossJoin() },
                { name: 'Filtered Cross Join (Recommendations)', fn: () => this.testFilteredCrossJoin() },
                { name: 'Complex Aggregation (GROUP BY/HAVING)', fn: () => this.testComplexAggregation() },
                { name: 'Complex JOINs with Window Functions', fn: () => this.testComplexJoinWithWindowFunctions() },
                { name: 'Recursive CTE', fn: () => this.testRecursiveCTE() },
                { name: 'JSON Aggregation', fn: () => this.testJSONAggregation() },
                { name: 'Full-Text Search Simulation', fn: () => this.testFullTextSearch() },
                { name: 'Transaction Performance', fn: () => this.testTransactionPerformance() }
            ];
            
            for (const test of tests) {
                try {
                    const result = await this.runTest(test.name, test.fn, 3);
                    testResults.push(result);
                } catch (error) {
                    console.error(`❌ Test "${test.name}" failed:`, error.message);
                    testResults.push({
                        testName: test.name,
                        error: error.message,
                        avgTime: null
                    });
                }
            }
            
            // Performance comparison test
            console.log('\n🔍 Index Performance Comparison:');
            console.log('─'.repeat(50));
            
            const withIndexes = await this.runTest('With Indexes', () => this.testFilteredCrossJoin(), 3);
            const withoutIndexes = await this.runTest('Without Indexes', () => this.testWithoutIndexes(), 3);
            
            const improvementPercent = ((withoutIndexes.avgTime - withIndexes.avgTime) / withoutIndexes.avgTime * 100).toFixed(1);
            console.log(`\n📈 Index Performance Improvement: ${improvementPercent}%`);
            
            // Summary Report
            await this.generateSummaryReport(testResults);
            
        } catch (error) {
            console.error('❌ Test suite failed:', error.message);
        } finally {
            await this.pool.end();
        }
    }
    
    async generateSummaryReport(results) {
        console.log('\n📋 PERFORMANCE SUMMARY REPORT');
        console.log('═'.repeat(60));
        
        const successfulTests = results.filter(r => !r.error);
        const failedTests = results.filter(r => r.error);
        
        // Sort by average time
        successfulTests.sort((a, b) => a.avgTime - b.avgTime);
        
        console.log(`✅ Successful Tests: ${successfulTests.length}`);
        console.log(`❌ Failed Tests: ${failedTests.length}`);
        
        if (successfulTests.length > 0) {
            console.log('\n🏆 Fastest Queries:');
            successfulTests.slice(0, 3).forEach((test, index) => {
                console.log(`${index + 1}. ${test.testName}: ${test.avgTime.toFixed(2)}ms`);
            });
            
            console.log('\n🐌 Slowest Queries:');
            successfulTests.slice(-3).reverse().forEach((test, index) => {
                console.log(`${index + 1}. ${test.testName}: ${test.avgTime.toFixed(2)}ms`);
            });
        }
        
        if (failedTests.length > 0) {
            console.log('\n❌ Failed Tests:');
            failedTests.forEach(test => {
                console.log(`- ${test.testName}: ${test.error}`);
            });
        }
        
        // Export results to file
        const reportData = {
            timestamp: new Date().toISOString(),
            summary: {
                totalTests: results.length,
                successful: successfulTests.length,
                failed: failedTests.length
            },
            results
        };
        
        await fs.writeFile(
            'test-results.json', 
            JSON.stringify(reportData, null, 2)
        );
        
        console.log('\n📄 Detailed results saved to test-results.json');
    }
}

// Run tests if this file is executed directly
if (require.main === module) {
    const tester = new QueryTester();
    tester.runAllTests().catch(console.error);
}

module.exports = QueryTester; 