import express from "express";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/verify", verifyToken, (req, res) => {
  res.json({
    success: true,
    user: {
      uid: req.user.uid,
      email: req.user.email || null,
      name: req.user.name || null,
    },
  });
});

export default router;
