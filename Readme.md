# Complex Database Query Engine

## Assignment 3: Advanced Database Operations with Node.js & PostgreSQL

A comprehensive Node.js application demonstrating advanced database operations including cross joins, complex aggregations, transactions, and query optimization techniques.

## 🎯 Learning Objectives

- **Cross Join Methods**: Implement Cartesian products and filtered recommendations
- **Complex DB Operations**: GROUP BY with HAVING, JOINs with subqueries, window functions
- **Transaction Management**: ACID compliance with BEGIN/COMMIT/ROLLBACK
- **Performance Optimization**: Index usage, query profiling, pagination
- **Security**: Prepared statements and SQL injection prevention

## 📸 Application Screenshots

### Database Connection (PostgreSQL)
![PostgreSQL Connection](./ss/PSQL.png)
*Connected to PostgreSQL database with sample tables*

### Create Order Transaction
![Create Order](./ss/CreateOrder.png)
*Demonstrating transaction management with order creation*

### Custom Query Execution
![Custom Query](./ss/CustomQuery.png)
*Interactive custom query interface with results*

### Order Analysis Per User
![Order Per User](./ss/OrderPerUSer.png)
*Complex aggregation showing order statistics per user*

## 📋 Requirements Met

✅ **Database Connection**: PostgreSQL using `pg` library with connection pooling  
✅ **Cross Join Queries**: User-product recommendations with filtering  
✅ **Complex Aggregations**: Users with orders >$1000 using GROUP BY/HAVING  
✅ **Advanced JOINs**: Top-selling products per user with subqueries  
✅ **Prepared Statements**: All queries use parameterized statements  
✅ **CLI Interface**: Interactive command-line interface  
✅ **Express Endpoints**: REST API for web-based queries  
✅ **Transaction Support**: Multi-operation transactions with error handling  
✅ **Performance Optimization**: Indexes, OFFSET/FETCH, query profiling  
✅ **Pagination**: Large result set handling  
✅ **CSV Export**: Results export using Node.js `fs` module  

## 🛠 Setup Instructions

### Prerequisites

- Node.js (v14+)
- PostgreSQL (v12+)
- Git

### 1. Clone and Install

```bash
git clone <repository-url>
cd DBQUERENGINE 
npm install
```

### 2. Database Setup

Create PostgreSQL database:

```sql
-- Connect to PostgreSQL as superuser
CREATE DATABASE query_engine_db;
CREATE USER your_username WITH PASSWORD 'your_password';
GRANT ALL PRIVILEGES ON DATABASE query_engine_db TO your_username;
```

### 3. Environment Configuration




Update `.env` with your database credentials:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=query_engine_db
DB_USER=your_username
DB_PASSWORD=your_password
PORT=3000
```

### 4. Initialize Database

```bash
node index.js
# Then select option 1 to initialize database
```

## 🚀 Running the Application

### CLI Mode (Interactive)

```bash
npm start
```

**Available Commands:**
1. Initialize Database - Create schema and sample data
2. Cross Join Product Recommendations - Generate user-product Cartesian products
3. Users with High Order Value - Find users spending >$1000
4. Top-Selling Products Per User - Complex JOINs with window functions
5. Create Order - Transaction demo with stock updates
6. Performance Analysis - Query execution time profiling
7. Export Data to CSV - Export results to CSV files
8. View Database Stats - Current database statistics

### Web API Mode

```bash
node Express.js
```

**API Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/api/stats` | Database statistics |
| GET | `/api/recommendations` | Cross join recommendations |
| GET | `/api/users/high-value` | High-value users |
| GET | `/api/users/top-products` | Top products per user |
| POST | `/api/orders` | Create new order (transaction) |
| GET | `/api/performance/:queryType` | Performance analysis |
| GET | `/api/export/:dataType` | Export data (JSON/CSV) |
| POST | `/api/query/custom` | Execute custom SELECT queries |

## 📊 Database Schema

### Tables

**users**
```sql
id SERIAL PRIMARY KEY
name VARCHAR(100) NOT NULL
email VARCHAR(150) UNIQUE NOT NULL
created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
```

**products**
```sql
id SERIAL PRIMARY KEY
name VARCHAR(100) NOT NULL
price DECIMAL(10, 2) NOT NULL
stock_quantity INTEGER DEFAULT 0
category VARCHAR(50)
created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
```

**orders**
```sql
id SERIAL PRIMARY KEY
user_id INTEGER REFERENCES users(id)
product_id INTEGER REFERENCES products(id)
quantity INTEGER NOT NULL CHECK (quantity > 0)
order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
total_amount DECIMAL(10, 2)
```

### Indexes for Performance

```sql
CREATE INDEX idx_orders_user_id ON orders(user_id);
CREATE INDEX idx_orders_product_id ON orders(product_id);
CREATE INDEX idx_orders_order_date ON orders(order_date);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_price ON products(price);
```

## 🔍 Key Query Examples

### 1. Cross Join with Filtering (Product Recommendations)

```sql
SELECT 
    u.id as user_id, u.name as user_name,
    p.id as product_id, p.name as product_name, p.price
FROM users u
CROSS JOIN products p
WHERE NOT EXISTS (
    SELECT 1 FROM orders o 
    WHERE o.user_id = u.id AND o.product_id = p.id
)
AND p.price BETWEEN $1 AND $2
ORDER BY u.id, p.price DESC
LIMIT $3 OFFSET $4;
```

### 2. Complex Aggregation with GROUP BY/HAVING

```sql
SELECT 
    u.id, u.name, u.email,
    COUNT(o.id) as total_orders,
    SUM(o.total_amount) as total_spent,
    AVG(o.total_amount) as avg_order_value
FROM users u
INNER JOIN orders o ON u.id = o.user_id
GROUP BY u.id, u.name, u.email
HAVING SUM(o.total_amount) > $1
ORDER BY total_spent DESC;
```

### 3. Complex JOINs with Window Functions

```sql
WITH user_product_totals AS (
    SELECT 
        u.id as user_id, u.name as user_name,
        p.id as product_id, p.name as product_name,
        SUM(o.quantity) as total_quantity,
        ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY SUM(o.quantity) DESC) as rank
    FROM users u
    JOIN orders o ON u.id = o.user_id
    JOIN products p ON o.product_id = p.id
    GROUP BY u.id, u.name, p.id, p.name
)
SELECT * FROM user_product_totals WHERE rank = 1;
```

### 4. Transaction Example

```javascript
async function createOrderWithTransaction(userId, productId, quantity) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        // Check product availability
        const product = await client.query(
            'SELECT name, price, stock_quantity FROM products WHERE id = $1',
            [productId]
        );
        
        // Insert order
        await client.query(
            'INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES ($1, $2, $3, $4)',
            [userId, productId, quantity, product.price * quantity]
        );
        
        // Update stock
        await client.query(
            'UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2',
            [quantity, productId]
        );
        
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}
```



## 📈 Performance Benchmarks

Sample performance results (your results may vary):

| Query Type | Avg Time | Rows | Optimization |
|------------|----------|------|--------------|
| Basic Cross Join | 5ms | 100 | Indexed |
| Filtered Cross Join | 12ms | 50 | Indexed + LIMIT |
| Complex Aggregation | 8ms | 5 | GROUP BY optimization |
| Window Functions | 15ms | 20 | CTE optimization |

## 🔧 Advanced Features

### Custom Query Execution

Execute custom SELECT queries via API:

```bash
curl -X POST http://localhost:3000/api/query/custom \
  -H "Content-Type: application/json" \
  -d '{
    "query": "SELECT u.name, COUNT(o.id) as orders FROM users u LEFT JOIN orders o ON u.id = o.user_id GROUP BY u.id, u.name",
    "params": []
  }'
```

### CSV Export

Export query results to CSV:

```bash
# Via API
curl "http://localhost:3000/api/export/high-value-users?format=csv" -o users.csv

# Via CLI
# Select option 7 in the CLI menu
```

### Pagination

Handle large datasets with pagination:

```bash
# API with pagination
curl "http://localhost:3000/api/recommendations?limit=20&offset=40"
```

## 🔒 Security Features

- **Prepared Statements**: All queries use parameterized statements
- **SQL Injection Prevention**: Input validation and sanitization
- **Connection Security**: SSL support for production databases
- **Query Restrictions**: Custom query endpoint only allows SELECT statements

## 🚨 Error Handling

- Transaction rollback on errors
- Connection pool error recovery  
- Graceful shutdown handling
- Comprehensive error logging

## 📁 Project Structure

```
complex-database-query-engine/
├── index.js                 # Main CLI application
├── express-server.js        # Web API server
├── package.json            # Dependencies and scripts
├── .env                    # Environment configuration
├── README.md               # This file
├── ss/                     # Screenshots directory
│   ├── PSQL.png           # PostgreSQL connection
│   ├── CreateOrder.png    # Order creation demo
│   ├── CustomQuery.png    # Custom query interface
│   └── OrderPerUSer.png   # Order analysis per user
├── test/
│   └── test-queries.js     # Performance tests
└── docs/
    └── api-examples.md     # API usage examples
```

## 🎓 Learning Outcomes

After completing this assignment, you'll understand:

1. **Cross Join Operations**: When and how to use Cartesian products effectively
2. **Complex SQL**: Advanced JOINs, subqueries, window functions, and CTEs
3. **Database Optimization**: Index strategies and query performance tuning
4. **Transaction Management**: ACID properties and error handling
5. **Node.js Database Integration**: Connection pooling and prepared statements
6. **API Design**: RESTful endpoints for database operations
7. **Performance Testing**: Benchmarking and profiling database queries

## 🐛 Troubleshooting

### Common Issues

**Connection Errors:**
```
Error: connect ECONNREFUSED 127.0.0.1:5432
```
- Ensure PostgreSQL is running
- Check database credentials in `.env`
- Verify database exists and user has permissions

**Performance Issues:**
```
Query timeout after 30 seconds
```
- Check if indexes are properly created
- Use LIMIT for large result sets
- Consider query optimization

**Memory Issues:**
```
JavaScript heap out of memory
```
- Implement pagination for large datasets
- Use streaming for CSV exports
- Optimize connection pool settings

### Debug Mode

Enable detailed logging:

```bash
NODE_ENV=development npm start
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 📚 Additional Resources

- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [Node.js pg Library](https://node-postgres.com/)
- [SQL Performance Tuning](https://use-the-index-luke.com/)
- [Database Design Principles](https://www.postgresql.org/docs/current/ddl.html)

---

**Assignment Completion Checklist:**

- [x] Cross join implementation with filtering
- [x] Complex operations with GROUP BY/HAVING
- [x] JOIN queries with subqueries
- [x] Prepared statements for security
- [x] CLI and Express endpoints
- [x] Transaction management
- [x] Query optimization with indexes
- [x] Performance profiling
- [x] Pagination support
- [x] CSV export functionality
- [x] Comprehensive error handling
- [x] Documentation and examples 