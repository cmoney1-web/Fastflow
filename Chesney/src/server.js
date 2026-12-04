import express from "express";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { addAuthRoutes } from "./auth.js";
import { addOwnerRoutes } from "./restaurantOwner.js";

// Set up the routes using the supplied database connection.
export function createApp(db) {
  const app = express();

  app.use(express.json());
  const requireAuth = addAuthRoutes(app, db);
  addOwnerRoutes(app, db, requireAuth);

  app.get("/", (req, res) => {
    res.send("FoodFlow API is running.");
  });

  // Restaurant browsing and menus.
  app.get("/api/restaurants", async (req, res) => {
    const result = await db.query("SELECT * FROM restaurants ORDER BY id");
    return res.json(result.rows);
  });

  app.get("/api/restaurants/:id", async (req, res) => {
    try {
      const restaurant_id = Number(req.params.id);

      if (!Number.isInteger(restaurant_id) || restaurant_id <= 0 || restaurant_id > 2147483647) {
        return res.status(400).json({
          message: "Invalid restaurant ID.",
        });
      }
      const result = await db.query("SELECT * FROM restaurants WHERE id = $1", [
        restaurant_id,
      ]);

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: "Restaurant not found",
        });
      } else {
        res.status(200).json(result.rows[0]);
      }
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  });

  app.get("/api/restaurants/:id/menu", async (req, res) => {
    try {
      const restaurant_id1 = Number(req.params.id);

      if (
        !Number.isInteger(restaurant_id1) ||
        restaurant_id1 <= 0 ||
        restaurant_id1 > 2147483647
      ) {
        return res.status(400).json({
          message: "Invalid restaurant ID",
        });
      }
      const result = await db.query(
        "SELECT * FROM menu_items WHERE restaurant_id = $1 AND available = TRUE ORDER BY id",
        [restaurant_id1],
      );

      // An existing restaurant can have an empty menu.
      if (result.rows.length === 0) {
        const restaurant = await db.query("SELECT id FROM restaurants WHERE id = $1", [restaurant_id1]);
        if (restaurant.rows.length === 0) {
          return res.status(404).json({ message: "Restaurant not found." });
        }
      }
      return res.json(result.rows);
    } catch (error) {
      console.error(error);
      res.status(500).json({
        message: "Internal server error",
      });
    }
  });

  // Place an order: validate the items, calculate the total, then save it.
  app.post("/api/restaurants/:id/orders", requireAuth, async (req, res) => {
    let client;
    let transactionStarted = false;
    let connectionError;

    function rejectOrder(status, message) {
      const error = new Error(message);
      error.status = status;
      throw error;
    }

    try {
      const restaurantId = Number(req.params.id);

      if (
        !Number.isInteger(restaurantId) ||
        restaurantId <= 0 ||
        restaurantId > 2147483647
      ) {
        rejectOrder(400, "Invalid restaurant ID");
      }

      const items = req.body?.items;
      const customerName = req.body?.customer_name;
      const deliveryAddress = req.body?.delivery_address;

      if (!Array.isArray(items) || items.length === 0) {
        rejectOrder(400, "Include at least one menu item");
      }

      if (
        typeof customerName !== "string" ||
        !customerName.trim() ||
        customerName.trim().length > 150
      ) {
        rejectOrder(400, "Provide a customer name of up to 150 characters");
      }

      if (
        typeof deliveryAddress !== "string" ||
        !deliveryAddress.trim()
      ) {
        rejectOrder(400, "Provide a delivery address");
      }

      // Validate IDs and quantities before querying the database.
      for (const item of items) {

        if (
          !item ||
          !Number.isInteger(item.menu_item_id) ||
          item.menu_item_id <= 0 ||
          item.menu_item_id > 2147483647
        ) {
          rejectOrder(400, "Each item needs a valid menu_item_id");
        }

        // This also checks that it fits PostgreSQL's INTEGER column.
        if (
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > 2147483647
        ) {
          rejectOrder(400, "Each quantity must be a positive whole number");
        }
      }

      // Borrow one connection for the entire transaction.
      client = await db.connect();

      await client.query("BEGIN");
      transactionStarted = true;

      const restaurantResult = await client.query(
        `SELECT id, delivery_fee
         FROM restaurants
         WHERE id = $1
         FOR SHARE`,
        [restaurantId]
      );

      if (restaurantResult.rows.length === 0) {
        rejectOrder(404, "Restaurant not found");
      }

      const itemIds = items.map((item) => item.menu_item_id);

      // FOR SHARE keeps prices and availability stable during this transaction.
      const result = await client.query(
        `SELECT id, restaurant_id, name, price, available
         FROM menu_items
         WHERE id = ANY($1::INTEGER[])
         ORDER BY id
         FOR SHARE`,
        [itemIds]
      );

      const validatedItems = [];

      for (const item of items) {
        const menuItem = result.rows.find(
          (row) => row.id === item.menu_item_id
        );

        if (!menuItem) {
          rejectOrder(
            404,
            `Menu item ${item.menu_item_id} does not exist`
          );
        }

        if (menuItem.restaurant_id !== restaurantId) {
          rejectOrder(
            400,
            `${menuItem.name} belongs to another restaurant`
          );
        }

        if (menuItem.available !== true) {
          rejectOrder(
            400,
            `${menuItem.name} is currently unavailable`
          );
        }

        validatedItems.push({
          menu_item_id: menuItem.id,
          name: menuItem.name,
          quantity: item.quantity,
          unit_price: menuItem.price,
        });
      }

      let subtotalInCents = 0;

      for (const item of validatedItems) {
        const priceInCents = Math.round(
          Number(item.unit_price) * 100
        );

        subtotalInCents += priceInCents * item.quantity;
      }

      const deliveryFeeInCents = Math.round(
        Number(restaurantResult.rows[0].delivery_fee) * 100
      );

      const totalInCents = subtotalInCents + deliveryFeeInCents;

      // Ensure the total fits the database's NUMERIC(10, 2) column.
      if (
        !Number.isSafeInteger(totalInCents) ||
        totalInCents < 0 ||
        totalInCents > 9999999999
      ) {
        rejectOrder(400, "Order total is too large");
      }

      const subtotal = (subtotalInCents / 100).toFixed(2);
      const deliveryFee = (deliveryFeeInCents / 100).toFixed(2);
      const totalAmount = (totalInCents / 100).toFixed(2);

      const orderResult = await client.query(
        `INSERT INTO orders (
           restaurant_id,
           customer_id,
           customer_name,
           delivery_address,
           delivery_fee,
           total_amount
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, status, created_at`,
        [
          restaurantId,
          // Take the customer ID from authentication, not the request body.
          req.user.id,
          customerName.trim(),
          deliveryAddress.trim(),
          deliveryFee,
          totalAmount,
        ]
      );

      const order = orderResult.rows[0];

      for (const item of validatedItems) {
        await client.query(
          `INSERT INTO order_items (
             order_id,
             menu_item_id,
             item_name,
             quantity,
             unit_price
           )
           VALUES ($1, $2, $3, $4, $5)`,
          [
            order.id,
            item.menu_item_id,
            item.name,
            item.quantity,
            item.unit_price,
          ]
        );
      }

      await client.query("COMMIT");
      transactionStarted = false;

      return res.status(201).json({
        message: "Order created successfully",
        order_id: order.id,
        status: order.status,
        items: validatedItems,
        subtotal,
        delivery_fee: deliveryFee,
        total: totalAmount,
        created_at: order.created_at,
      });
    } catch (error) {
      if (client && transactionStarted) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          connectionError = rollbackError;
          console.error("Rollback failed:", rollbackError);
        }
      }

      console.error(error);

      return res.status(error.status ?? 500).json({
        message: error.status
          ? error.message
          : "Unable to create the order",
      });
    } finally {
      // Return the connection, or discard it if rollback failed.
      if (client) {
        client.release(connectionError);
      }
    }
  });

  // A customer sees only orders linked to the user who signed in.
  app.get("/api/orders", requireAuth, async (req, res) => {
    const result = await db.query(
      `SELECT orders.id, orders.restaurant_id, restaurants.name AS restaurant_name,
              orders.status, orders.total_amount, orders.created_at
       FROM orders JOIN restaurants ON restaurants.id = orders.restaurant_id
       WHERE orders.customer_id = $1
       ORDER BY orders.created_at DESC, orders.id DESC`,
      [req.user.id]
    );
    return res.json(result.rows);
  });

  app.get("/api/orders/:id", requireAuth, async (req, res) => {
    const order_id = Number(req.params.id);

    if (!Number.isInteger(order_id) || order_id <= 0 || order_id > 2147483647) {
      return res.status(400).json({
        message: "Invalid order ID.",
      });
    }
    try {
      // The customer or the restaurant's owner can view this order.
      const result = await db.query(
        `SELECT orders.id AS order_id, orders.restaurant_id, restaurants.name AS restaurant_name,
                orders.customer_name, orders.delivery_address, orders.status, orders.delivery_fee,
                orders.total_amount, orders.created_at, order_items.menu_item_id,
                order_items.item_name, order_items.quantity, order_items.unit_price
         FROM orders JOIN restaurants ON restaurants.id = orders.restaurant_id
         LEFT JOIN order_items ON orders.id = order_items.order_id
         WHERE orders.id = $1 AND (orders.customer_id = $2 OR restaurants.owner_user_id = $2)
         ORDER BY order_items.id`,
        [order_id, req.user.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ message: "Order not found." });
      }
      return res.json(result.rows);
    } catch (error) {
      console.error(error);
      return res.status(500).json({ message: "Unable to retrieve order." });
    }
  });

  // Restaurant owners can move an order through its delivery stages.
  app.patch("/api/orders/:id/status", requireAuth, async (req, res) => {
    const order_id = Number(req.params.id);
    const status = req.body?.status;

    if (!Number.isInteger(order_id) || order_id <= 0 || order_id > 2147483647) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
    }
    // Each current status lists the changes allowed from it.
    const allowedChanges = {
      confirmed: ["preparing", "cancelled"],
      preparing: ["out_for_delivery", "cancelled"],
      out_for_delivery: ["delivered"],
      delivered: [],
      cancelled: [],
    };

    if (typeof status !== "string" || !Object.hasOwn(allowedChanges, status)) {
      return res.status(400).json({
        success: false,
        message: "Provide a valid order status.",
      });
    }

    try {
      const result = await db.query(
        `SELECT orders.id, orders.status
         FROM orders JOIN restaurants ON restaurants.id = orders.restaurant_id
         WHERE orders.id = $1 AND restaurants.owner_user_id = $2`,
        [order_id, req.user.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Order not found.",
        });
      }
      const currentStatus = result.rows[0].status;

      // Reject skipped stages and changes to delivered or cancelled orders.
      if (!allowedChanges[currentStatus]?.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Cannot change ${currentStatus} to ${status}`,
        });
      }

      // Update only if another request has not already changed the status.
      const updatedResult = await db.query(
        `UPDATE orders SET status = $1
         WHERE id = $2 AND status = $3 AND EXISTS (
           SELECT 1 FROM restaurants
           WHERE restaurants.id = orders.restaurant_id AND restaurants.owner_user_id = $4
         ) RETURNING *`,
        [status, order_id, currentStatus, req.user.id]
      );

      if (updatedResult.rows.length === 0) {
        return res.status(409).json({
          success: false,
          message: "The order changed. Retrieve it again before retrying.",
        });
      }

      return res.status(200).json({
        success: true,
        order: updatedResult.rows[0],
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({
        success: false,
        message: "Unable to update order.",
      });
    }

  });
  // Keep API errors readable, including malformed JSON from Postman.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ message: "Invalid JSON request body." });
    }
    console.error(error.code || error.name);
    return res.status(500).json({ message: "The server could not complete the request." });
  });

  return app;
}

// Start the API when this file is run directly. Tests only use createApp above.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.PGPASSWORD) {
    throw new Error("Set PGPASSWORD in .env before starting the API.");
  }

  // pg reads the database settings from the PG* environment variables.
  const db = new pg.Pool();
  const port = 3000;

  try {
    await db.query("SELECT 1");
    const app = createApp(db);
    app.listen(port, "127.0.0.1", () => {
      console.log(`FoodFlow API running at http://127.0.0.1:${port}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error.code || error.name);
    await db.end();
    process.exitCode = 1;
  }
}
