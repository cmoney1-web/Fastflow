import bcrypt from "bcrypt";

export function addAuthRoutes(app, db) {
  const saltRounds = 10;

  // Login and protected routes share the same password verification.
  async function checkCredentials(username, password) {
    if (!username || !password || Buffer.byteLength(password, "utf8") > 72) {
      return null;
    }

    const result = await db.query(
      "SELECT id, username, password FROM users WHERE username = $1",
      [username]
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return null;
    }
    return { id: user.id, username: user.username };
  }

  async function requireAuth(req, res, next) {
    res.set("Cache-Control", "no-store");
    try {
      const [scheme, encoded] = (req.get("Authorization") ?? "").split(" ");

      if (scheme.toLowerCase() === "basic" && encoded) {
        const credentials = Buffer.from(encoded, "base64").toString("utf8");
        const separator = credentials.indexOf(":");
        // Split on the first colon so passwords can contain colons.
        if (separator > 0) {
          const username = credentials.slice(0, separator);
          const password = credentials.slice(separator + 1);
          const user = await checkCredentials(username, password);

          if (user) {
            req.user = user;
            return next();
          }
        }
      }

      res.set("WWW-Authenticate", 'Basic realm="FoodFlow", charset="UTF-8"');
      return res.status(401).json({
        success: false,
        message: "Enter a valid username and password using Basic Auth.",
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({
        success: false,
        message: "Could not check your credentials.",
      });
    }
  }

  app.get("/api/user", requireAuth, (req, res) => {
    return res.status(200).json(req.user);
  });

  app.post("/api/register", async (req, res) => {
    const username = req.body?.username;
    const password = req.body?.password;

    if (typeof username !== "string" || !username ||
        typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required.",
      });
    }

    if (!username.trim() || username.length > 100 || username.includes(":") || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Use a username of up to 100 characters without colons and a password of up to 72 bytes.",
      });
    }

    try {
      const checkResult = await db.query("SELECT * FROM users WHERE username = $1", [
        username,
      ]);

      if (checkResult.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: "Username already exists. Please sign in.",
        });
      }
      const hashedPassword = await bcrypt.hash(password, saltRounds);

      await db.query("INSERT INTO users (username, password) VALUES ($1, $2)", [
        username,
        hashedPassword,
      ]);

      return res.status(200).json({
        success: true,
        message: "Account created successfully.",
      });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(400).json({ success: false, message: "Username already exists." });
      }
      console.error(err);
      return res.status(500).json({
        success: false,
        message: "Registration failed. Please try again.",
      });
    }
  });
  app.post("/api/login", async (req, res) => {
    const username = req.body?.username;
    const password = req.body?.password;

    if (typeof username !== "string" || !username ||
        typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required.",
      });
    }

    try {
      const user = await checkCredentials(username, password);

      if (user) {
        return res.status(200).json({
          success: true,
          message: "Login successful.",
        });
      }

      return res.status(401).json({
        success: false,
        message: "Wrong username or password. Try again.",
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({
        success: false,
        message: "Login failed.",
      });
    }
  });

  return requireAuth;
}
