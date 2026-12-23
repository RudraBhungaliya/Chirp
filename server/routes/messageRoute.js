import express from "express";
import auth from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";
import * as messages from "../controllers/messageController.js";

const router = express.Router();

// Authorised by the signature in the link (see services/media.js)
router.get("/file/:id", messages.getFile);

router.use(auth);

router.get("/sync", messages.syncMessages);
router.get("/search", messages.searchMessages);
router.get("/starred", messages.getStarred);
router.post("/forward", messages.forwardMessages);

router.get("/:chatId", messages.getMessages);
router.post("/:chatId", messages.sendMessage);
router.post("/:chatId/file", messages.canUpload, upload.single("file"), messages.sendFileMessage);
router.put("/:chatId/read", messages.markChatAsRead);
router.get("/:chatId/search", messages.searchMessages);
router.get("/:chatId/media", messages.getChatMedia);
router.patch("/:chatId/:messageId", messages.editMessage);
router.delete("/:chatId/:messageId", messages.deleteMessage);
router.put("/:chatId/:messageId/reaction", messages.reactToMessage);
router.put("/:chatId/:messageId/star", messages.starMessage);

export default router;
