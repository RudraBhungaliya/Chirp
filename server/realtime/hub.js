import env from "../config/env.js";
import { background } from "../utils/background.js";
import { publish } from "./bus.js";

// Lets controllers and services push events without importing the gateway
let io = null;

export const setIo = (instance) => {
  io = instance;
};

export const userRoom = (userId) => `user:${userId}`;
export const deviceRoom = (userId, device) => `device:${userId}:${device}`;

export const emitLocally = (rooms, event, payload, except) => {
  const target = io?.to(rooms);
  (except ? target?.except(except) : target)?.emit(event, payload);
};

export const emitToRooms = (rooms, event, payload, except) => {
  if (!rooms.length) return;
  emitLocally(rooms, event, payload, except);
  if (env.cluster) background(publish(rooms, event, payload, except), `Publishing ${event}`);
};

export const emitToUser = (userId, event, payload) =>
  emitToRooms([userRoom(userId)], event, payload);

export const emitToUsers = (userIds, event, payload) =>
  emitToRooms([...new Set(userIds.map(userRoom))], event, payload);
