import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import bcrypt from "bcrypt";
import { createApp } from "../src/server.js";

// Each test supplies pretend database responses, so your real data is untouched.
async function startTestServer(t, db) {
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

const password = "test-password";
const user = { id: 7, username: "customer", password: await bcrypt.hash(password, 4) };
const authorization = "Basic " + Buffer.from(`customer:${password}`).toString("base64");

test("registering an account saves a hashed password", async (t) => {
  let savedUser;
  const db = {
    async query(sql, values) {
      if (sql.startsWith("INSERT INTO users")) savedUser = values;
      return { rows: [] };
    },
  };
  const url = await startTestServer(t, db);
  const response = await fetch(url + "/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "newcustomer", password }),
  });

  assert.equal(response.status, 200);
  assert.equal(savedUser[0], "newcustomer");
  assert.notEqual(savedUser[1], password);
  assert.equal(await bcrypt.compare(password, savedUser[1]), true);
});

test("a customer must sign in before placing an order", async (t) => {
  let databaseUsed = false;
  const db = {
    async query() {
      databaseUsed = true;
      return { rows: [] };
    },
  };
  const url = await startTestServer(t, db);
  const response = await fetch(url + "/api/restaurants/1/orders", { method: "POST" });

  assert.equal(response.status, 401);
  assert.equal(databaseUsed, false);
});

test("a signed in user cannot view orders for a restaurant they do not own", async (t) => {
  let ownershipCheck;
  const db = {
    async query(sql, values) {
      if (sql.includes("FROM users")) return { rows: [user] };
      if (sql.includes("owner_user_id")) ownershipCheck = values;
      // No matching restaurant means this user is not its owner.
      return { rows: [] };
    },
  };
  const url = await startTestServer(t, db);
  const response = await fetch(url + "/api/restaurants/1/orders", {
    headers: { Authorization: authorization },
  });

  assert.equal(response.status, 404);
  assert.deepEqual(ownershipCheck, [1, user.id]);
});

test("an order uses database prices and the signed in customer", async (t) => {
  let savedOrder;
  let savedItem;
  let committed = false;
  let released = false;

  // These are the responses PostgreSQL would return for a restaurant and dish.
  const connection = {
    async query(sql, values) {
      if (sql.includes("FROM restaurants")) {
        return { rows: [{ id: 1, delivery_fee: "2.50" }] };
      }
      if (sql.includes("FROM menu_items")) {
        return { rows: [{ id: 3, restaurant_id: 1, name: "Pizza", price: "10.25", available: true }] };
      }
      if (sql.includes("INSERT INTO orders")) {
        savedOrder = values;
        return { rows: [{ id: 12, status: "confirmed" }] };
      }
      if (sql.includes("INSERT INTO order_items")) savedItem = values;
      if (sql === "COMMIT") committed = true;
      return { rows: [] };
    },
    release() { released = true; },
  };
  const db = {
    async query() { return { rows: [user] }; },
    async connect() { return connection; },
  };
  const url = await startTestServer(t, db);
  const response = await fetch(url + "/api/restaurants/1/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authorization },
    body: JSON.stringify({
      customer_name: "Test Customer",
      delivery_address: "1 Test Street",
      customer_id: 999,
      total_amount: "0.01",
      items: [{ menu_item_id: 3, quantity: 2, price: "0.01" }],
    }),
  });
  const order = await response.json();

  // Two pizzas at 10.25 plus 2.50 delivery should cost 23.00.
  assert.equal(response.status, 201);
  assert.equal(order.total, "23.00");
  assert.deepEqual(savedOrder, [1, user.id, "Test Customer", "1 Test Street", "2.50", "23.00"]);
  assert.deepEqual(savedItem, [12, 3, "Pizza", 2, "10.25"]);
  assert.equal(committed, true);
  assert.equal(released, true);
});
