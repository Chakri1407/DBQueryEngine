// Complex Database Query Engine - Assignment 3
// Focus: Cross joins, complex DB operations, transactions

const { Pool } = require('pg');
const fs = require('fs').promises;
const readline = require('readline');

class DatabaseQueryEngine {
    constructor() {
        // PostgreSQL connection pool
        this.pool = new Pool({
            user: 'postgres',
            host: 'localhost',
            database: 'postgres',
            password: 'Chakru@1221',
            port: 5432,
            max: 20,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 2000,
        });
        
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });
    }

    // Initialize database schema and sample data
    async initializeDatabase() {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');

            // Drop existing tables
            await client.query(`
                DROP TABLE IF EXISTS orders CASCADE;
                DROP TABLE IF EXISTS products CASCADE;
                DROP TABLE IF EXISTS users CASCADE;
            `);

            // Create users table
            await client.query(`
                CREATE TABLE users (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    email VARCHAR(150) UNIQUE NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Create products table
            await client.query(`
                CREATE TABLE products (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    price DECIMAL(10, 2) NOT NULL,
                    stock_quantity INTEGER DEFAULT 0,
                    category VARCHAR(50),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Create orders table
            await client.query(`
                CREATE TABLE orders (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
                    quantity INTEGER NOT NULL CHECK (quantity > 0),
                    order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    total_amount DECIMAL(10, 2)
                )
            `);

            // Insert sample users
            await client.query(`
                INSERT INTO users (name, email) VALUES 
                ('Alice Johnson', 'alice@example.com'),
                ('Bob Smith', 'bob@example.com'),
                ('Charlie Brown', 'charlie@example.com'),
                ('Diana Prince', 'diana@example.com'),
                ('Eve Wilson', 'eve@example.com'),
                ('Frank Miller', 'frank@example.com'),
                ('Grace Lee', 'grace@example.com'),
                ('Henry Davis', 'henry@example.com'),
                ('Ivy Chen', 'ivy@example.com'),
                ('Jack Thompson', 'jack@example.com')
            `);

            // Insert sample products
            await client.query(`
                INSERT INTO products (name, price, stock_quantity, category) VALUES 
                ('Laptop Pro', 1299.99, 50, 'Electronics'),
                ('Wireless Headphones', 199.99, 100, 'Electronics'),
                ('Coffee Maker', 79.99, 75, 'Appliances'),
                ('Running Shoes', 129.99, 200, 'Sports'),
                ('Book: JS Mastery', 49.99, 500, 'Books'),
                ('Smartphone', 899.99, 80, 'Electronics'),
                ('Desk Chair', 249.99, 30, 'Furniture'),
                ('Water Bottle', 24.99, 300, 'Sports'),
                ('Tablet', 399.99, 60, 'Electronics'),
                ('Backpack', 89.99, 150, 'Accessories')
            `);

            // Insert sample orders with calculated totals
            const orderQueries = [
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (1, 1, 1, 1299.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (1, 2, 2, 399.98)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (2, 3, 1, 79.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (2, 4, 3, 389.97)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (3, 5, 2, 99.98)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (3, 6, 1, 899.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (4, 7, 1, 249.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (4, 8, 5, 124.95)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (5, 9, 1, 399.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (5, 10, 2, 179.98)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (1, 6, 1, 899.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (2, 1, 1, 1299.99)",
                "INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES (3, 2, 3, 599.97)"
            ];

            for (const query of orderQueries) {
                await client.query(query);
            }

            // Create indexes for optimization
            await client.query('CREATE INDEX idx_orders_user_id ON orders(user_id)');
            await client.query('CREATE INDEX idx_orders_product_id ON orders(product_id)');
            await client.query('CREATE INDEX idx_orders_order_date ON orders(order_date)');
            await client.query('CREATE INDEX idx_products_category ON products(category)');
            await client.query('CREATE INDEX idx_products_price ON products(price)');

            await client.query('COMMIT');
            console.log('✅ Database initialized successfully with sample data and indexes');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // 1. Cross join with filtering for product recommendations
    async getUserProductRecommendations(limit = 50, offset = 0) {
        const query = `
            SELECT 
                u.id as user_id,
                u.name as user_name,
                u.email,
                p.id as product_id,
                p.name as product_name,
                p.price,
                p.category,
                CASE 
                    WHEN EXISTS (
                        SELECT 1 FROM orders o 
                        WHERE o.user_id = u.id AND o.product_id = p.id
                    ) THEN 'Already Purchased'
                    ELSE 'Recommendation'
                END as recommendation_status
            FROM users u
            CROSS JOIN products p
            WHERE NOT EXISTS (
                SELECT 1 FROM orders o 
                WHERE o.user_id = u.id AND o.product_id = p.id
            )
            AND p.price BETWEEN $1 AND $2
            ORDER BY u.id, p.price DESC
            LIMIT $3 OFFSET $4
        `;
        
        const startTime = Date.now();
        const result = await this.pool.query(query, [50, 1500, limit, offset]);
        const executionTime = Date.now() - startTime;
        
        console.log(`\n🔍 Cross Join Product Recommendations (Execution time: ${executionTime}ms)`);
        console.log('─'.repeat(80));
        
        return {
            data: result.rows,
            count: result.rowCount,
            executionTime
        };
    }

    // 2. Complex aggregation: Users with total order value > $1000
    async getUsersWithHighOrderValue(threshold = 1000) {
        const query = `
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
            HAVING SUM(o.total_amount) > $1
            ORDER BY total_spent DESC
        `;
        
        const startTime = Date.now();
        const result = await this.pool.query(query, [threshold]);
        const executionTime = Date.now() - startTime;
        
        console.log(`\n💰 Users with Total Orders > $${threshold} (Execution time: ${executionTime}ms)`);
        console.log('─'.repeat(80));
        
        return {
            data: result.rows,
            count: result.rowCount,
            executionTime
        };
    }

    // 3. Complex JOIN with subqueries: Top-selling products per user
    async getTopSellingProductsPerUser() {
        const query = `
            WITH user_product_totals AS (
                SELECT 
                    u.id as user_id,
                    u.name as user_name,
                    p.id as product_id,
                    p.name as product_name,
                    p.category,
                    SUM(o.quantity) as total_quantity,
                    SUM(o.total_amount) as total_spent,
                    ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY SUM(o.quantity) DESC) as rank
                FROM users u
                JOIN orders o ON u.id = o.user_id
                JOIN products p ON o.product_id = p.id
                GROUP BY u.id, u.name, p.id, p.name, p.category
            )
            SELECT 
                user_id,
                user_name,
                product_id,
                product_name,
                category,
                total_quantity,
                total_spent
            FROM user_product_totals
            WHERE rank = 1
            ORDER BY user_id
        `;
        
        const startTime = Date.now();
        const result = await this.pool.query(query);
        const executionTime = Date.now() - startTime;
        
        console.log(`\n🏆 Top-Selling Product Per User (Execution time: ${executionTime}ms)`);
        console.log('─'.repeat(80));
        
        return {
            data: result.rows,
            count: result.rowCount,
            executionTime
        };
    }

    // 4. Transaction example: Create order and update stock
    async createOrderWithTransaction(userId, productId, quantity) {
        const client = await this.pool.connect();
        
        try {
            await client.query('BEGIN');
            
            // Check product availability
            const productResult = await client.query(
                'SELECT name, price, stock_quantity FROM products WHERE id = $1',
                [productId]
            );
            
            if (productResult.rows.length === 0) {
                throw new Error('Product not found');
            }
            
            const product = productResult.rows[0];
            
            if (product.stock_quantity < quantity) {
                throw new Error(`Insufficient stock. Available: ${product.stock_quantity}, Requested: ${quantity}`);
            }
            
            // Calculate total amount
            const totalAmount = parseFloat(product.price) * quantity;
            
            // Insert order
            const orderResult = await client.query(
                `INSERT INTO orders (user_id, product_id, quantity, total_amount) 
                 VALUES ($1, $2, $3, $4) RETURNING id`,
                [userId, productId, quantity, totalAmount]
            );
            
            // Update product stock
            await client.query(
                'UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2',
                [quantity, productId]
            );
            
            await client.query('COMMIT');
            
            console.log(`\n✅ Order created successfully!`);
            console.log(`Order ID: ${orderResult.rows[0].id}`);
            console.log(`Product: ${product.name}`);
            console.log(`Quantity: ${quantity}`);
            console.log(`Total Amount: $${totalAmount.toFixed(2)}`);
            
            return orderResult.rows[0];
            
        } catch (error) {
            await client.query('ROLLBACK');
            console.log(`\n❌ Transaction failed: ${error.message}`);
            throw error;
        } finally {
            client.release();
        }
    }

    // 5. Query performance analysis
    async analyzeQueryPerformance(queryName, queryFunc) {
        console.log(`\n📊 Performance Analysis for: ${queryName}`);
        console.log('─'.repeat(50));
        
        const iterations = 5;
        const times = [];
        
        for (let i = 0; i < iterations; i++) {
            const startTime = Date.now();
            await queryFunc();
            const executionTime = Date.now() - startTime;
            times.push(executionTime);
            console.log(`Run ${i + 1}: ${executionTime}ms`);
        }
        
        const avgTime = times.reduce((sum, time) => sum + time, 0) / times.length;
        const minTime = Math.min(...times);
        const maxTime = Math.max(...times);
        
        console.log(`\nPerformance Summary:`);
        console.log(`Average: ${avgTime.toFixed(2)}ms`);
        console.log(`Min: ${minTime}ms`);
        console.log(`Max: ${maxTime}ms`);
        
        return { avg: avgTime, min: minTime, max: maxTime };
    }

    // 6. Export results to CSV
    async exportToCSV(data, filename) {
        if (!data || data.length === 0) {
            console.log('No data to export');
            return;
        }
        
        const headers = Object.keys(data[0]).join(',');
        const rows = data.map(row => 
            Object.values(row).map(value => 
                typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : value
            ).join(',')
        );
        
        const csvContent = [headers, ...rows].join('\n');
        
        await fs.writeFile(filename, csvContent);
        console.log(`\n📄 Data exported to ${filename}`);
    }

    // 7. Paginated query helper
    async getPaginatedResults(queryFunc, page = 1, pageSize = 20) {
        const offset = (page - 1) * pageSize;
        const result = await queryFunc(pageSize, offset);
        
        const totalPages = Math.ceil(result.count / pageSize);
        
        return {
            ...result,
            pagination: {
                currentPage: page,
                pageSize,
                totalPages,
                hasNext: page < totalPages,
                hasPrev: page > 1
            }
        };
    }

    // CLI Menu System
    async showMenu() {
        console.log('\n' + '═'.repeat(60));
        console.log('🗄️  COMPLEX DATABASE QUERY ENGINE');
        console.log('═'.repeat(60));
        console.log('1. Initialize Database');
        console.log('2. Cross Join Product Recommendations');
        console.log('3. Users with High Order Value (>$1000)');
        console.log('4. Top-Selling Products Per User');
        console.log('5. Create Order (Transaction Demo)');
        console.log('6. Performance Analysis');
        console.log('7. Export Data to CSV');
        console.log('8. View Database Stats');
        console.log('0. Exit');
        console.log('─'.repeat(60));
    }

    async getDatabaseStats() {
        const queries = {
            users: 'SELECT COUNT(*) as count FROM users',
            products: 'SELECT COUNT(*) as count FROM products',
            orders: 'SELECT COUNT(*) as count FROM orders',
            totalRevenue: 'SELECT SUM(total_amount) as revenue FROM orders'
        };
        
        const stats = {};
        for (const [key, query] of Object.entries(queries)) {
            const result = await this.pool.query(query);
            stats[key] = result.rows[0];
        }
        
        console.log('\n📊 Database Statistics:');
        console.log('─'.repeat(30));
        console.log(`Users: ${stats.users.count}`);
        console.log(`Products: ${stats.products.count}`);
        console.log(`Orders: ${stats.orders.count}`);
        console.log(`Total Revenue: $${parseFloat(stats.totalRevenue.revenue || 0).toFixed(2)}`);
    }

    async promptUser(question) {
        return new Promise((resolve) => {
            this.rl.question(question, resolve);
        });
    }

    // Main CLI loop
    async run() {
        console.log('🚀 Starting Complex Database Query Engine...');
        
        try {
            while (true) {
                await this.showMenu();
                const choice = await this.promptUser('Enter your choice (0-8): ');
                
                switch (choice.trim()) {
                    case '1':
                        await this.initializeDatabase();
                        break;
                        
                    case '2':
                        const recommendations = await this.getUserProductRecommendations();
                        console.table(recommendations.data.slice(0, 10));
                        break;
                        
                    case '3':
                        const highValueUsers = await this.getUsersWithHighOrderValue();
                        console.table(highValueUsers.data);
                        break;
                        
                    case '4':
                        const topProducts = await this.getTopSellingProductsPerUser();
                        console.table(topProducts.data);
                        break;
                        
                    case '5':
                        const userId = await this.promptUser('Enter User ID: ');
                        const productId = await this.promptUser('Enter Product ID: ');
                        const quantity = await this.promptUser('Enter Quantity: ');
                        await this.createOrderWithTransaction(
                            parseInt(userId), 
                            parseInt(productId), 
                            parseInt(quantity)
                        );
                        break;
                        
                    case '6':
                        await this.analyzeQueryPerformance(
                            'Cross Join Recommendations',
                            () => this.getUserProductRecommendations(10)
                        );
                        break;
                        
                    case '7':
                        const data = await this.getUsersWithHighOrderValue();
                        await this.exportToCSV(data.data, 'high_value_users.csv');
                        break;
                        
                    case '8':
                        await this.getDatabaseStats();
                        break;
                        
                    case '0':
                        console.log('👋 Goodbye!');
                        this.rl.close();
                        await this.pool.end();
                        return;
                        
                    default:
                        console.log('❌ Invalid choice. Please try again.');
                }
                
                await this.promptUser('\nPress Enter to continue...');
            }
        } catch (error) {
            console.error('❌ Application error:', error.message);
            this.rl.close();
            await this.pool.end();
        }
    }
}

// Start the application
if (require.main === module) {
    const app = new DatabaseQueryEngine();
    app.run().catch(console.error);
}

module.exports = DatabaseQueryEngine; 