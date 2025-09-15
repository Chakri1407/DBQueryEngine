-- Database Setup Script for Query Engine
-- Run this after creating the query_engine_db database

-- Create Users table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Products table
CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100),
    price DECIMAL(10, 2) NOT NULL,
    stock_quantity INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Orders table
CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1,
    total_amount DECIMAL(10, 2) NOT NULL,
    order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_quantity_positive CHECK (quantity > 0),
    CONSTRAINT check_total_amount_positive CHECK (total_amount >= 0)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_product_id ON orders(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);

-- Insert sample users
INSERT INTO users (name, email) VALUES 
    ('John Doe', 'john.doe@email.com'),
    ('Jane Smith', 'jane.smith@email.com'),
    ('Bob Johnson', 'bob.johnson@email.com'),
    ('Alice Brown', 'alice.brown@email.com'),
    ('Charlie Wilson', 'charlie.wilson@email.com'),
    ('Diana Davis', 'diana.davis@email.com'),
    ('Eva Martinez', 'eva.martinez@email.com'),
    ('Frank Miller', 'frank.miller@email.com'),
    ('Grace Lee', 'grace.lee@email.com'),
    ('Henry Taylor', 'henry.taylor@email.com')
ON CONFLICT (email) DO NOTHING;

-- Insert sample products
INSERT INTO products (name, category, price, stock_quantity) VALUES 
    ('Laptop Pro 15"', 'Electronics', 1299.99, 50),
    ('Wireless Headphones', 'Electronics', 199.99, 100),
    ('Gaming Mouse', 'Electronics', 79.99, 75),
    ('Coffee Maker', 'Home & Kitchen', 149.99, 30),
    ('Yoga Mat', 'Sports & Fitness', 29.99, 200),
    ('Running Shoes', 'Sports & Fitness', 129.99, 60),
    ('Desk Chair', 'Furniture', 299.99, 25),
    ('Standing Desk', 'Furniture', 599.99, 15),
    ('Smartphone', 'Electronics', 799.99, 40),
    ('Tablet 10"', 'Electronics', 449.99, 35),
    ('Backpack', 'Travel', 89.99, 80),
    ('Water Bottle', 'Sports & Fitness', 24.99, 150),
    ('LED Monitor', 'Electronics', 349.99, 45),
    ('Keyboard Mechanical', 'Electronics', 159.99, 65),
    ('Blender', 'Home & Kitchen', 99.99, 40)
ON CONFLICT DO NOTHING;

-- Insert sample orders to create realistic data relationships
INSERT INTO orders (user_id, product_id, quantity, total_amount) VALUES 
    -- John Doe orders
    (1, 1, 1, 1299.99),
    (1, 2, 1, 199.99),
    (1, 13, 1, 349.99),
    
    -- Jane Smith orders
    (2, 4, 1, 149.99),
    (2, 5, 2, 59.98),
    (2, 12, 1, 24.99),
    
    -- Bob Johnson orders
    (3, 9, 1, 799.99),
    (3, 10, 1, 449.99),
    (3, 11, 1, 89.99),
    
    -- Alice Brown orders
    (4, 6, 1, 129.99),
    (4, 5, 1, 29.99),
    (4, 12, 2, 49.98),
    
    -- Charlie Wilson orders
    (5, 7, 1, 299.99),
    (5, 8, 1, 599.99),
    (5, 1, 1, 1299.99),
    
    -- Diana Davis orders
    (6, 15, 1, 99.99),
    (6, 4, 1, 149.99),
    (6, 12, 3, 74.97),
    
    -- Eva Martinez orders
    (7, 2, 1, 199.99),
    (7, 3, 1, 79.99),
    (7, 14, 1, 159.99),
    
    -- Frank Miller orders
    (8, 6, 2, 259.98),
    (8, 5, 1, 29.99),
    
    -- Grace Lee orders
    (9, 10, 1, 449.99),
    (9, 11, 1, 89.99),
    
    -- Henry Taylor orders
    (10, 9, 1, 799.99),
    (10, 13, 2, 699.98),
    (10, 14, 1, 159.99),
    
    -- Additional orders for high-value users
    (1, 8, 1, 599.99),  -- John becomes high-value
    (3, 1, 1, 1299.99), -- Bob becomes high-value
    (5, 9, 1, 799.99),  -- Charlie becomes high-value
    (10, 1, 1, 1299.99) -- Henry becomes high-value
ON CONFLICT DO NOTHING;

-- Update product stock quantities based on orders
UPDATE products SET stock_quantity = stock_quantity - (
    SELECT COALESCE(SUM(quantity), 0) 
    FROM orders 
    WHERE orders.product_id = products.id
);

-- Create a function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers to automatically update updated_at
CREATE TRIGGER update_users_updated_at 
    BEFORE UPDATE ON users 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_products_updated_at 
    BEFORE UPDATE ON products 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Display summary of created data
SELECT 'Database setup completed successfully!' as status;
SELECT COUNT(*) as total_users FROM users;
SELECT COUNT(*) as total_products FROM products;
SELECT COUNT(*) as total_orders FROM orders;
SELECT SUM(total_amount) as total_revenue FROM orders; 