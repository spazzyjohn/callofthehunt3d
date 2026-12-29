import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type { MultiplayerPlayerState, WeatherCondition } from './src/types/game';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOM_PLAYERS = 8;
const VALID_WEATHERS: WeatherCondition[] = ['clear', 'cloudy', 'fog', 'rain', 'storm'];
const HUNTER_COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#fb7185', '#a78bfa', '#facc15', '#2dd4bf', '#f97316'];

interface RoomMember {
  ws: WebSocket;
  state: MultiplayerPlayerState;
}

interface GameRoom {
  code: string;
  hostId: string;
  weather: WeatherCondition;
  harvestedAnimalIds: Set<string>;
  members: Map<string, RoomMember>;
}

const rooms = new Map<string, GameRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `H${Date.now().toString().slice(-5)}`;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Hunter';
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 18);
  return cleaned || 'Hunter';
}

function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function finiteNum(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function broadcastRoom(room: GameRoom, payload: object, excludeId?: string): void {
  const json = JSON.stringify(payload);
  for (const [memberId, member] of room.members.entries()) {
    if (excludeId && memberId === excludeId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(json);
    }
  }
}

function sendRoomSnapshot(room: GameRoom): void {
  const players = Array.from(room.members.values()).map((m) => m.state);
  const harvestedAnimalIds = Array.from(room.harvestedAnimalIds);
  for (const member of room.members.values()) {
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(
        JSON.stringify({
          type: 'room_state',
          roomCode: room.code,
          playerId: member.state.id,
          hostId: room.hostId,
          weather: room.weather,
          players,
          harvestedAnimalIds,
        })
      );
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentRoom: GameRoom | null = null;
    let playerId = `p_${Math.random().toString(36).slice(2, 10)}`;

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      const room = currentRoom;
      currentRoom = null;
      room.members.delete(playerId);
      if (room.members.size === 0) {
        rooms.delete(room.code);
        return;
      }
      if (room.hostId === playerId) {
        const nextHost = room.members.keys().next().value;
        if (nextHost) room.hostId = nextHost;
      }
      sendRoomSnapshot(room);
    };

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString());
      } catch {
        return;
      }
      const type = msg.type;

      if (type === 'create_room' || type === 'join_room') {
        leaveCurrentRoom();
        const hunterName = sanitizeName(msg.name);
        let room: GameRoom | undefined;

        if (type === 'create_room') {
          const code = generateRoomCode();
          const reqWeather = VALID_WEATHERS.includes(msg.weather as WeatherCondition)
            ? (msg.weather as WeatherCondition)
            : 'clear';
          room = {
            code,
            hostId: playerId,
            weather: reqWeather,
            harvestedAnimalIds: new Set(),
            members: new Map(),
          };
          rooms.set(code, room);
        } else {
          const code = sanitizeCode(msg.roomCode);
          room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', message: `Room "${code}" not found.` }));
            return;
          }
          if (room.members.size >= MAX_ROOM_PLAYERS) {
            ws.send(JSON.stringify({ type: 'error', message: 'Hunting room is full (max 8).' }));
            return;
          }
        }

        const color = HUNTER_COLORS[room.members.size % HUNTER_COLORS.length];
        const initialPlayer: MultiplayerPlayerState = {
          id: playerId,
          name: hunterName,
          color,
          x: finiteNum(msg.x, 0),
          y: finiteNum(msg.y, 1.9),
          z: finiteNum(msg.z, 3.8),
          yaw: finiteNum(msg.yaw, Math.PI),
          pitch: finiteNum(msg.pitch, 0),
          crouching: Boolean(msg.crouching),
          aiming: Boolean(msg.aiming),
          grounded: msg.grounded !== undefined ? Boolean(msg.grounded) : true,
          reloading: Boolean(msg.reloading),
          moveSpeed: finiteNum(msg.moveSpeed, 0),
          equippedTool: typeof msg.equippedTool === 'string' ? msg.equippedTool.slice(0, 40) : 'rifle_walnut',
          hatId: typeof msg.hatId === 'string' ? msg.hatId.slice(0, 64) : undefined,
          jacketId: typeof msg.jacketId === 'string' ? msg.jacketId.slice(0, 64) : undefined,
          trousersId: typeof msg.trousersId === 'string' ? msg.trousersId.slice(0, 64) : undefined,
          bootsId: typeof msg.bootsId === 'string' ? msg.bootsId.slice(0, 64) : undefined,
          glovesId: typeof msg.glovesId === 'string' ? msg.glovesId.slice(0, 64) : undefined,
          backpackId: typeof msg.backpackId === 'string' ? msg.backpackId.slice(0, 64) : undefined,
          headShape:
            msg.headShape === 'round' || msg.headShape === 'oval' || msg.headShape === 'square'
              ? msg.headShape
              : 'round',
          skinTone: typeof msg.skinTone === 'string' ? msg.skinTone.slice(0, 16) : undefined,
          updatedAt: Date.now(),
        };

        room.members.set(playerId, { ws, state: initialPlayer });
        currentRoom = room;
        sendRoomSnapshot(room);
        return;
      }

      if (type === 'leave_room') {
        leaveCurrentRoom();
        ws.send(JSON.stringify({ type: 'left_room' }));
        return;
      }

      if (!currentRoom) return;
      const member = currentRoom.members.get(playerId);
      if (!member) return;

      if (type === 'player_state') {
        member.state.x = finiteNum(msg.x, member.state.x);
        member.state.y = finiteNum(msg.y, member.state.y);
        member.state.z = finiteNum(msg.z, member.state.z);
        member.state.yaw = finiteNum(msg.yaw, member.state.yaw);
        member.state.pitch = finiteNum(msg.pitch, member.state.pitch);
        member.state.crouching = Boolean(msg.crouching);
        member.state.aiming = Boolean(msg.aiming);
        member.state.grounded = msg.grounded !== undefined ? Boolean(msg.grounded) : true;
        member.state.reloading = Boolean(msg.reloading);
        member.state.moveSpeed = finiteNum(msg.moveSpeed, 0);
        if (typeof msg.equippedTool === 'string') {
          member.state.equippedTool = msg.equippedTool.slice(0, 40);
        }
        member.state.hatId = typeof msg.hatId === 'string' && msg.hatId ? msg.hatId.slice(0, 64) : undefined;
        member.state.jacketId = typeof msg.jacketId === 'string' && msg.jacketId ? msg.jacketId.slice(0, 64) : undefined;
        member.state.trousersId = typeof msg.trousersId === 'string' && msg.trousersId ? msg.trousersId.slice(0, 64) : undefined;
        member.state.bootsId = typeof msg.bootsId === 'string' && msg.bootsId ? msg.bootsId.slice(0, 64) : undefined;
        member.state.glovesId = typeof msg.glovesId === 'string' && msg.glovesId ? msg.glovesId.slice(0, 64) : undefined;
        member.state.backpackId = typeof msg.backpackId === 'string' && msg.backpackId ? msg.backpackId.slice(0, 64) : undefined;
        if (msg.headShape === 'round' || msg.headShape === 'oval' || msg.headShape === 'square') {
          member.state.headShape = msg.headShape;
        }
        if (typeof msg.skinTone === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.skinTone)) {
          member.state.skinTone = msg.skinTone;
        }
        member.state.updatedAt = Date.now();
        broadcastRoom(
          currentRoom,
          { type: 'player_update', player: member.state },
          playerId
        );
      } else if (type === 'player_shot') {
        broadcastRoom(
          currentRoom,
          {
            type: 'player_shot',
            playerId,
            x: finiteNum(msg.x, member.state.x),
            y: finiteNum(msg.y, member.state.y),
            z: finiteNum(msg.z, member.state.z),
            dx: finiteNum(msg.dx, 0),
            dy: finiteNum(msg.dy, 0),
            dz: finiteNum(msg.dz, -1),
            weaponMode: typeof msg.weaponMode === 'string' ? msg.weaponMode.slice(0, 32) : 'rifle_walnut',
          },
          playerId
        );
      } else if (type === 'animal_harvested' && typeof msg.animalId === 'string') {
        const animalId = msg.animalId.slice(0, 64);
        if (!currentRoom.harvestedAnimalIds.has(animalId)) {
          currentRoom.harvestedAnimalIds.add(animalId);
          broadcastRoom(
            currentRoom,
            {
              type: 'animal_harvested',
              animalId,
              hunterName: member.state.name,
            },
            playerId
          );
        }
      } else if (
        type === 'weather_sync' &&
        VALID_WEATHERS.includes(msg.weather as WeatherCondition)
      ) {
        currentRoom.weather = msg.weather as WeatherCondition;
        broadcastRoom(
          currentRoom,
          { type: 'weather_changed', weather: currentRoom.weather },
          playerId
        );
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wilderness Hunter server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
