// Express.js Server Implementation
// Alternative to CLI interface for web-based queries

const express = require('express');
const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');

class DatabaseQueryServer {
    constructor() {
        this.app = express();
        this.port = process.env.PORT || 3000;
        
        // PostgreSQL connection pool
        this.pool = new Pool({
            user: process.env.DB_USER || 'your_username',
            host: process.env.DB_HOST || 'localhost',
            database: process.env.DB_NAME || 'query_engine_db',
            password: process.env.DB_PASSWORD || 'your_password',
            port: process.env.DB_PORT || 5432,
            max: 20,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 2000,
        });

        this.setupMiddleware();
        this.setupRoutes();
    }

    setupMiddleware() {
        this.app.use(express.json());
        this.app.use(express.urlencoded({ extended: true }));
        
        // CORS middleware
        this.app.use((req, res, next) => {
            res.header('Access-Control-Allow-Origin', '*');
            res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
            res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            next();
        });

        // Request logging
        this.app.use((req, res, next) => {
            console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
            next();
        });
    }

    setupRoutes() {
        // Health check
        this.app.get('/health', (req, res) => {
            res.json({ status: 'OK', timestamp: new Date().toISOString() });
        });

        // Database statistics
        this.app.get('/api/stats', this.asyncHandler(this.getStats.bind(this)));

        // Cross join recommendations
        this.app.get('/api/recommendations', this.asyncHandler(this.getRecommendations.bind(this)));

        // High value users
        this.app.get('/api/users/high-value', this.asyncHandler(this.getHighValueUsers.bind(this)));

        // Top products per user
        this.app.get('/api/users/top-products', this.asyncHandler(this.getTopProducts.bind(this)));

        // Create order (transaction)
        this.app.post('/api/orders', this.asyncHandler(this.createOrder.bind(this)));

        // Performance analysis
        this.app.get('/api/performance/:queryType', this.asyncHandler(this.performanceAnalysis.bind(this)));

        // Export data
        this.app.get('/api/export/:dataType', this.asyncHandler(this.exportData.bind(this)));

        // Custom query execution
        this.app.post('/api/query/custom', this.asyncHandler(this.executeCustomQuery.bind(this)));

        // Serve static files (for a simple frontend)
        this.app.use(express.static('public'));

        // Error handler
        this.app.use(this.errorHandler.bind(this));
    }

    // Async wrapper for route handlers
    asyncHandler(fn) {
        return (req, res, next) => {
            Promise.resolve(fn(req, res, next)).catch(next);
        };
    }

    // Route implementations
    async getStats(req, res) {
        const queries = {
            users: 'SELECT COUNT(*) as count FROM users',
            products: 'SELECT COUNT(*) as count FROM products',
            orders: 'SELECT COUNT(*) as count FROM orders',
            totalRevenue: 'SELECT COALESCE(SUM(total_amount), 0) as revenue FROM orders',
            avgOrderValue: 'SELECT COALESCE(AVG(total_amount), 0) as avg_value FROM orders'
        };

        const stats = {};
        const startTime = Date.now();

        for (const [key, query] of Object.entries(queries)) {
            const result = await this.pool.query(query);
            stats[key] = result.rows[0];
        }

        const executionTime = Date.now() - startTime;

        res.json({
            success: true,
            data: stats,
            executionTime,
            timestamp: new Date().toISOString()
        });
    }

    async getRecommendations(req, res) {
        const { limit = 50, offset = 0, minPrice = 0, maxPrice = 10000 } = req.query;

        const query = `
            SELECT 
                u.id as user_id,
                u.name as user_name,
                u.email,
                p.id as product_id,
                p.name as product_name,
                p.price,
                p.category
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
        const result = await this.pool.query(query, [minPrice, maxPrice, limit, offset]);
        const executionTime = Date.now() - startTime;

        res.json({
            success: true,
            data: result.rows,
            count: result.rowCount,
            executionTime,
            pagination: {
                limit: parseInt(limit),
                offset: parseInt(offset),
                hasMore: result.rowCount === parseInt(limit)
            }
        });
    }

    async getHighValueUsers(req, res) {
        const { threshold = 1000 } = req.query;

        const query = `
            SELECT 
                u.id,
                u.name,
                u.email,
                COUNT(o.id) as total_orders,
                COALESCE(SUM(o.total_amount), 0) as total_spent,
                COALESCE(AVG(o.total_amount), 0) as avg_order_value,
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

        res.json({
            success: true,
            data: result.rows,
            count: result.rowCount,
            executionTime,
            threshold: parseFloat(threshold)
        });
    }

    async getTopProducts(req, res) {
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

        res.json({
            success: true,
            data: result.rows,
            count: result.rowCount,
            executionTime
        });
    }

    async createOrder(req, res) {
        const { userId, productId, quantity } = req.body;

        if (!userId || !productId || !quantity) {
            return res.status(400).json({
                success: false,
                error: 'Missing required fields: userId, productId, quantity'
            });
        }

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
                 VALUES ($1, $2, $3, $4) RETURNING id, order_date`,
                [userId, productId, quantity, totalAmount]
            );

            // Update product stock
            await client.query(
                'UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2',
                [quantity, productId]
            );

            await client.query('COMMIT');

            res.json({
                success: true,
                data: {
                    orderId: orderResult.rows[0].id,
                    orderDate: orderResult.rows[0].order_date,
                    productName: product.name,
                    quantity,
                    totalAmount,
                    remainingStock: product.stock_quantity - quantity
                }
            });

        } catch (error) {
            await client.query('ROLLBACK');
            res.status(400).json({
                success: false,
                error: error.message
            });
        } finally {
            client.release();
        }
    }

    async performanceAnalysis(req, res) {
        const { queryType } = req.params;
        const iterations = parseInt(req.query.iterations) || 5;

        const queryMap = {
            'recommendations': () => this.pool.query(`
                SELECT COUNT(*) FROM users u
                CROSS JOIN products p
                WHERE NOT EXISTS (
                    SELECT 1 FROM orders o 
                    WHERE o.user_id = u.id AND o.product_id = p.id
                )
            `),
            'high-value': () => this.pool.query(`
                SELECT COUNT(*) FROM users u
                INNER JOIN orders o ON u.id = o.user_id
                GROUP BY u.id
                HAVING SUM(o.total_amount) > 1000
            `),
            'top-products': () => this.pool.query(`
                WITH user_product_totals AS (
                    SELECT u.id, p.id, SUM(o.quantity) as total_quantity,
                    ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY SUM(o.quantity) DESC) as rank
                    FROM users u
                    JOIN orders o ON u.id = o.user_id
                    JOIN products p ON o.product_id = p.id
                    GROUP BY u.id, p.id
                )
                SELECT COUNT(*) FROM user_product_totals WHERE rank = 1
            `)
        };

        const queryFunc = queryMap[queryType];
        if (!queryFunc) {
            return res.status(400).json({
                success: false,
                error: 'Invalid query type'
            });
        }

        const times = [];
        
        for (let i = 0; i < iterations; i++) {
            const startTime = Date.now();
            await queryFunc();
            const executionTime = Date.now() - startTime;
            times.push(executionTime);
        }

        const avgTime = times.reduce((sum, time) => sum + time, 0) / times.length;
        const minTime = Math.min(...times);
        const maxTime = Math.max(...times);

        res.json({
            success: true,
            data: {
                queryType,
                iterations,
                times,
                statistics: {
                    average: avgTime,
                    minimum: minTime,
                    maximum: maxTime,
                    standardDeviation: Math.sqrt(
                        times.reduce((sum, time) => sum + Math.pow(time - avgTime, 2), 0) / times.length
                    )
                }
            }
        });
    }

    async exportData(req, res) {
        const { dataType } = req.params;
        const format = req.query.format || 'json';

        const queryMap = {
            'high-value-users': `
                SELECT 
                    u.id, u.name, u.email,
                    COUNT(o.id) as total_orders,
                    SUM(o.total_amount) as total_spent,
                    AVG(o.total_amount) as avg_order_value
                FROM users u
                INNER JOIN orders o ON u.id = o.user_id
                GROUP BY u.id, u.name, u.email
                HAVING SUM(o.total_amount) > 1000
                ORDER BY total_spent DESC
            `,
            'product-sales': `
                SELECT 
                    p.id, p.name, p.category, p.price,
                    COUNT(o.id) as total_orders,
                    SUM(o.quantity) as total_quantity_sold,
                    SUM(o.total_amount) as total_revenue
                FROM products p
                LEFT JOIN orders o ON p.id = o.product_id
                GROUP BY p.id, p.name, p.category, p.price
                ORDER BY total_revenue DESC NULLS LAST
            `,
            'user-recommendations': `
                SELECT 
                    u.id as user_id, u.name as user_name,
                    p.id as product_id, p.name as product_name, p.price
                FROM users u
                CROSS JOIN products p
                WHERE NOT EXISTS (
                    SELECT 1 FROM orders o 
                    WHERE o.user_id = u.id AND o.product_id = p.id
                )
                ORDER BY u.id, p.price DESC
                LIMIT 100
            `
        };

        const query = queryMap[dataType];
        if (!query) {
            return res.status(400).json({
                success: false,
                error: 'Invalid data type'
            });
        }

        const startTime = Date.now();
        const result = await this.pool.query(query);
        const executionTime = Date.now() - startTime;

        if (format === 'csv') {
            const headers = Object.keys(result.rows[0] || {}).join(',');
            const rows = result.rows.map(row => 
                Object.values(row).map(value => 
                    typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : value
                ).join(',')
            );
            
            const csvContent = [headers, ...rows].join('\n');
            
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${dataType}.csv"`);
            res.send(csvContent);
        } else {
            res.json({
                success: true,
                data: result.rows,
                count: result.rowCount,
                executionTime,
                exportType: dataType
            });
        }
    }

    async executeCustomQuery(req, res) {
        const { query, params = [] } = req.body;

        if (!query) {
            return res.status(400).json({
                success: false,
                error: 'Query is required'
            });
        }

        // Basic SQL injection protection - only allow SELECT statements
        const trimmedQuery = query.trim().toUpperCase();
        if (!trimmedQuery.startsWith('SELECT') && !trimmedQuery.startsWith('WITH')) {
            return res.status(400).json({
                success: false,
                error: 'Only SELECT queries are allowed'
            });
        }

        try {
            const startTime = Date.now();
            const result = await this.pool.query(query, params);
            const executionTime = Date.now() - startTime;

            res.json({
                success: true,
                data: result.rows,
                count: result.rowCount,
                executionTime,
                query: query.substring(0, 100) + (query.length > 100 ? '...' : '')
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                error: error.message
            });
        }
    }

    errorHandler(error, req, res, next) {
        console.error('Server Error:', error);
        
        res.status(error.status || 500).json({
            success: false,
            error: error.message || 'Internal Server Error',
            timestamp: new Date().toISOString()
        });
    }

    async start() {
        try {
            // Test database connection
            const client = await this.pool.connect();
            await client.query('SELECT NOW()');
            client.release();
            console.log('✅ Database connection successful');

            this.app.listen(this.port, () => {
                console.log(`🚀 Server running on port ${this.port}`);
                console.log(`📊 API Documentation:`);
                console.log(`   Health Check: GET http://localhost:${this.port}/health`);
                console.log(`   Statistics: GET http://localhost:${this.port}/api/stats`);
                console.log(`   Recommendations: GET http://localhost:${this.port}/api/recommendations`);
                console.log(`   High Value Users: GET http://localhost:${this.port}/api/users/high-value`);
                console.log(`   Top Products: GET http://localhost:${this.port}/api/users/top-products`);
                console.log(`   Create Order: POST http://localhost:${this.port}/api/orders`);
                console.log(`   Performance: GET http://localhost:${this.port}/api/performance/:queryType`);
                console.log(`   Export Data: GET http://localhost:${this.port}/api/export/:dataType`);
                console.log(`   Custom Query: POST http://localhost:${this.port}/api/query/custom`);
            });
        } catch (error) {
            console.error('❌ Failed to start server:', error.message);
            process.exit(1);
        }
    }

    async stop() {
        await this.pool.end();
        console.log('🔌 Database connections closed');
    }
}

// Start server if this file is run directly
if (require.main === module) {
    require('dotenv').config();
    
    const server = new DatabaseQueryServer();
    
    // Graceful shutdown
    process.on('SIGINT', async () => {
        console.log('\n🛑 Received SIGINT, shutting down gracefully...');
        await server.stop();
        process.exit(0);
    });
    
    process.on('SIGTERM', async () => {
        console.log('\n🛑 Received SIGTERM, shutting down gracefully...');
        await server.stop();
        process.exit(0);
    });
    
    server.start().catch(console.error);
}

module.exports = DatabaseQueryServer; 