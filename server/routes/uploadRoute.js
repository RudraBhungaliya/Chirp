import express from "express";
import auth from "../middleware/auth.js";
import { beginUpload, PART_SIZE, storePart } from "../services/uploads.js";

const router = express.Router();
router.use(auth);

router.post("/", async (req, res) => {
  res.status(201).json(await beginUpload(req.userId, req.body));
});

router.put(
  "/:id/:index",
  express.raw({ type: "application/octet-stream", limit: PART_SIZE }),
  async (req, res) => {
    await storePart(req.params.id, req.userId, Number(req.params.index), req.body);
    res.json({ success: true });
  }
);

export default router;
