CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE users(id serial PRIMARY KEY, username text UNIQUE NOT NULL, full_name text NOT NULL,
  password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
  role text NOT NULL CHECK (role IN ('admin','manager','storekeeper','purchaser')));
CREATE TABLE suppliers(id serial PRIMARY KEY, name text NOT NULL CHECK (name<>''), phone text, email text, address text,
  active boolean NOT NULL DEFAULT true);
CREATE TABLE locations(code text PRIMARY KEY, zone text NOT NULL, capacity int NOT NULL CHECK (capacity>0));
CREATE TABLE products(id serial PRIMARY KEY, sku text UNIQUE NOT NULL CHECK (sku<>''), name text NOT NULL CHECK (name<>''),
  category text NOT NULL, unit text NOT NULL, supplier_id int NOT NULL REFERENCES suppliers,
  lead_time int NOT NULL CHECK (lead_time BETWEEN 1 AND 60), z numeric NOT NULL DEFAULT 1.65 CHECK (z>0),
  active boolean NOT NULL DEFAULT true);
CREATE TABLE lots(id serial PRIMARY KEY, product_id int NOT NULL REFERENCES products, location text NOT NULL REFERENCES locations,
  received_at timestamptz NOT NULL DEFAULT now(), expiry date, qty int NOT NULL CHECK (qty>=0));
CREATE TABLE movements(id serial PRIMARY KEY, lot_id int NOT NULL REFERENCES lots, qty int NOT NULL, kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), user_id int REFERENCES users);
CREATE TABLE outbound_orders(id serial PRIMARY KEY, product_id int NOT NULL REFERENCES products, customer text NOT NULL,
  qty int NOT NULL CHECK (qty>0), status text NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','SHIPPED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE stocktakes(id serial PRIMARY KEY, status text NOT NULL DEFAULT 'COUNTING' CHECK (status IN ('COUNTING','APPROVED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(), created_by int REFERENCES users, approved_by int REFERENCES users);
CREATE TABLE stocktake_lines(id serial PRIMARY KEY, stocktake_id int NOT NULL REFERENCES stocktakes, lot_id int NOT NULL REFERENCES lots,
  system_qty int NOT NULL, counted_qty int CHECK (counted_qty>=0));
CREATE TABLE demand_history(product_id int NOT NULL REFERENCES products, day date NOT NULL, qty int NOT NULL CHECK (qty>=0),
  PRIMARY KEY(product_id,day));
CREATE TABLE forecasts(product_id int PRIMARY KEY REFERENCES products, model text NOT NULL, horizon int NOT NULL,
  demand_horizon numeric NOT NULL, sigma numeric NOT NULL, ss numeric NOT NULL, rop numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE purchase_orders(id serial PRIMARY KEY, product_id int NOT NULL REFERENCES products,
  qty int NOT NULL CHECK (qty>=0), suggested_qty int NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','RECEIVED','REJECTED')),
  ss numeric, rop numeric, horizon int, model text, created_at timestamptz NOT NULL DEFAULT now(), approved_by int REFERENCES users);
CREATE UNIQUE INDEX one_pending_po ON purchase_orders(product_id) WHERE status='PENDING';
