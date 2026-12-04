# FoodFlow

A food ordering app for customers and restaurant owners, built with React, Express and PostgreSQL.

## Contents

1. [Introduction](#introduction)
2. [Technologies](#technologies)
3. [Features](#features)
4. [Setup](#setup)
5. [Usage](#usage)
6. [Contact](#contact)

## Introduction

FoodFlow brings restaurant browsing, ordering and order tracking into one app. Customers can find a meal and follow their order, while restaurant owners can manage dishes and incoming orders from their own dashboard.

The project connects a React interface to an Express REST API and a PostgreSQL database. The backend handles authentication, checks restaurant ownership and calculates order totals using prices from the database.

## Technologies

The main technologies and version ranges declared in [package.json](Chesney/package.json) are:

* JavaScript
* React 19 (`^19.0.0`)
* Node.js 22.15 or later
* Express 5 (`^5.3.0`)
* PostgreSQL with the `pg` library (`^8.23.1`)
* Tailwind CSS 4 (`^4.0.0`)
* Vite 6 (`^6.0.5`)
* bcrypt 6 (`^6.0.0`)

## Features

* Search restaurants by name or cuisine, filter by category or free delivery, and sort by rating or delivery time.
* Register and sign in with a username and password.
* Add dishes to a shopping bag, change quantities and place an order from one restaurant.
* View previous orders and follow delivery progress with automatic status updates.
* Manage menus, dish availability and order statuses through the restaurant owner dashboard.
* Browse on desktop or mobile with a responsive layout.

Passwords are hashed with bcrypt, and protected routes use HTTP Basic Authentication. Orders and their items are saved together in a database transaction.

## Setup

Install Node.js, npm and PostgreSQL before starting. The JavaScript dependencies are listed in [package.json](Chesney/package.json).

### Install dependencies

From the repository folder, run:

```sh
cd Chesney
npm install
```

### Set up the database

Create a PostgreSQL database named `Restaurant`. Run [chesney.sql](Chesney/src/chesney.sql) against it using pgAdmin or `psql`.

Copy `Chesney/.env.example` to `Chesney/.env` and set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD` for your local database. The `.env` file is ignored by Git. Keep your database password out of source files.

The SQL file creates the tables but does not include sample data. Add restaurant and menu records before trying the ordering flow.

### Start the app

Start the backend from the `Chesney` folder:

```sh
npm start
```

In another terminal, open the same folder and start the frontend:

```sh
npm run dev
```

Open the address printed by Vite, usually `http://127.0.0.1:5173`. The API runs on port `3000`, with Vite forwarding `/api` requests to it.

### Run the tests

From the `Chesney` folder, run:

```sh
npm test
```

There are four tests covering password hashing, sign in requirements, restaurant ownership and order totals. They use pretend database responses, so they do not need PostgreSQL or change your local data.

## Usage

Create an account, choose a restaurant and add dishes to your bag. Enter your name and delivery address at checkout, then use the tracking panel to follow the order through confirmed, preparing, out for delivery and delivered.

To try the owner dashboard, assign a registered account's user ID to a restaurant's `owner_user_id` column in PostgreSQL. Sign in with that account to edit its menu and manage orders.

## Contact

You can find me on GitHub at [cmoney1-web](https://github.com/cmoney1-web).
