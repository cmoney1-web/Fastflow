# FoodFlow

FoodFlow is a food ordering app built with React, Express and PostgreSQL. Customers can browse restaurants, order food and check the progress of their delivery. Restaurant owners can manage their menus and orders from a separate dashboard.

## What the app does

Customers can search for restaurants or cuisines, filter by category or free delivery, and sort by rating or delivery time. They can create an account, add meals to their bag and place an order with a delivery address.

Once an order is placed, customers can follow its status from confirmed to delivered and view their previous orders. The tracking panel refreshes automatically while an order is in progress.

Restaurant owners can add and edit dishes, mark items as unavailable and update order statuses. The interface also adjusts to mobile screens.

## Built with

The frontend uses React, JavaScript and Tailwind CSS, with Vite for development and builds. The backend uses Node.js and Express, and the data is stored in PostgreSQL.

Passwords are hashed with bcrypt. Protected API routes use HTTP Basic Authentication and check that customers and restaurant owners can only access the orders they are allowed to see.

## How it works

React sends requests to the Express API, which reads and updates the database. The server checks menu availability and calculates order totals using the prices stored in PostgreSQL, including delivery fees.

Each order and its items are saved in one database transaction. This means a failed order does not leave partially saved records behind.

## Running the project

You will need Node.js, npm and PostgreSQL installed.

Install the dependencies:

```sh
cd Chesney
npm install
```

Create a PostgreSQL database called `Restaurant`, then run [chesney.sql](Chesney/src/chesney.sql) using pgAdmin or `psql`. Update the database connection details in [server.js](Chesney/src/server.js) to match your local setup.

The SQL file creates the tables but does not include sample data, so you will need to add restaurants and menu items. To access the owner dashboard, register an account and set a restaurant's `owner_user_id` to that account's user ID.

Start the backend:

```sh
node src/server.js
```

Open another terminal in the `Chesney` folder and start the frontend:

```sh
npm run dev
```

Open the address shown by Vite, usually `http://127.0.0.1:5173`. The backend runs on port `3000`.
