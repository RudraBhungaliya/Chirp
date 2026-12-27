import express from "express";
import auth from "../middleware/auth.js";
import { receiveFile } from "../middleware/upload.js";
import * as statuses from "../controllers/statusController.js";

const router = express.Router();
router.use(auth);

router.get("/", statuses.getStatuses);
router.post("/", receiveFile, statuses.createStatus);
router.put("/:id/view", statuses.viewStatus);
router.post("/:id/reply", statuses.replyToStatus);
router.delete("/:id", statuses.deleteStatus);

export default router;
