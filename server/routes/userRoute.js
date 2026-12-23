import express from "express";
import auth from "../middleware/auth.js";
import { uploadAvatar } from "../middleware/upload.js";
import * as users from "../controllers/userController.js";

const router = express.Router();
router.use(auth);

router.get("/", users.getAllUsers);
router.get("/search", users.searchUsers);
router.get("/me", users.getMe);
router.put("/profile", users.updateProfile);
router.put("/avatar", uploadAvatar.single("avatar"), users.updateAvatar);
router.delete("/avatar", users.removeAvatar);
router.put("/privacy", users.updatePrivacy);
router.put("/:userId/block", users.setBlocked);

export default router;
