import express from "express";
import auth from "../middleware/auth.js";
import { uploadAvatar } from "../middleware/upload.js";
import * as chats from "../controllers/chatController.js";

const router = express.Router();
router.use(auth);

router.get("/", chats.getChats);
router.post("/", chats.createChat);
router.post("/group", chats.createGroup);
router.get("/:chatId", chats.getChat);
router.patch("/:chatId", chats.updateChat);
router.delete("/:chatId", chats.deleteChat);
router.put("/:chatId/avatar", uploadAvatar.single("avatar"), chats.updateGroupAvatar);
router.put("/:chatId/state", chats.updateState);
router.post("/:chatId/clear", chats.clearChat);
router.post("/:chatId/members", chats.addMembers);
router.delete("/:chatId/members/:userId", chats.removeMember);
router.put("/:chatId/admins/:userId", chats.setAdmin);

export default router;
