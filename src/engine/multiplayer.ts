import { MultiplayerPlayerState, MultiplayerRoomInfo, WeatherCondition } from '../types/game';

export interface RemoteShotEvent {
  playerId: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  weaponMode: string;
}

export interface MultiplayerClientHandlers {
  onRoomChange: (room: MultiplayerRoomInfo | null) => void;
  onRemotePlayersChange: (players: MultiplayerPlayerState[]) => void;
  onRemoteShot: (ev: RemoteShotEvent) => void;
  onRemoteHarvest: (animalId: string, hunterName: string) => void;
  onRemoteWeather: (weather: WeatherCondition) => void;
  onError: (message: string) => void;
}

interface PeerDataConnectionLike {
  peer: string;
  open: boolean;
  send: (data: unknown) => void;
  close: () => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface PeerInstanceLike {
  id: string;
  destroyed: boolean;
  connect: (id: string, opts?: { reliable?: boolean; serialization?: string }) => PeerDataConnectionLike;
  destroy: () => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface PeerConstructorLike {
  new (id?: string, options?: Record<string, unknown>): PeerInstanceLike;
}

const PEERJS_CDN_URLS = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
];
const PEER_PREFIX = 'wilderness-hunter-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PLAYER_COLORS = ['#d97706', '#2563eb', '#10b981', '#e11d48', '#a855f7', '#06b6d4'];

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
};

function generateShortRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function normalizeRoomCode(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/^WILDERNESS-HUNTER-/, '');
  return upper.replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

let peerCdnPromise: Promise<PeerConstructorLike> | null = null;

function injectPeerScript(url: string): Promise<PeerConstructorLike> {
  const win = window as unknown as { Peer?: PeerConstructorLike };
  if (win.Peer) return Promise.resolve(win.Peer);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    const timer = window.setTimeout(() => {
      script.remove();
      reject(new Error(`PeerJS CDN timed out: ${url}`));
    }, 8000);
    script.onload = () => {
      clearTimeout(timer);
      if (win.Peer) resolve(win.Peer);
      else reject(new Error('PeerJS script loaded without Peer global.'));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Failed to load ${url}`));
    };
    document.head.appendChild(script);
  });
}

function loadPeerJsFromCdn(): Promise<PeerConstructorLike> {
  const win = window as unknown as { Peer?: PeerConstructorLike };
  if (win.Peer) return Promise.resolve(win.Peer);
  if (peerCdnPromise) return peerCdnPromise;

  peerCdnPromise = (async () => {
    // Give the deferred <script> tag in index.html a brief window first
    const existing = document.querySelector<HTMLScriptElement>('script[src*="peerjs"]');
    if (existing) {
      const waitExisting = await new Promise<PeerConstructorLike | null>((resolve) => {
        let settled = false;
        const poll = window.setInterval(() => {
          if (win.Peer && !settled) {
            settled = true;
            clearInterval(poll);
            clearTimeout(giveUp);
            resolve(win.Peer);
          }
        }, 60);
        const giveUp = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            clearInterval(poll);
            resolve(null);
          }
        }, 5000);
      });
      if (waitExisting) return waitExisting;
    }

    let lastErr: unknown = new Error('Could not load PeerJS from CDN.');
    for (const url of PEERJS_CDN_URLS) {
      try {
        return await injectPeerScript(url);
      } catch (err) {
        lastErr = err;
      }
    }
    peerCdnPromise = null;
    throw lastErr instanceof Error ? lastErr : new Error('Could not load PeerJS from CDN.');
  })();

  return peerCdnPromise;
}

export class MultiplayerClient {
  private peer: PeerInstanceLike | null = null;
  private isHost = false;
  private localPlayerId = '';
  private hostConn: PeerDataConnectionLike | null = null;
  private hostConns = new Map<string, PeerDataConnectionLike>();
  private allPlayers = new Map<string, MultiplayerPlayerState>();
  private remotePlayers = new Map<string, MultiplayerPlayerState>();
  private room: MultiplayerRoomInfo | null = null;
  private handlers: MultiplayerClientHandlers;
  private lastStateSentAt = 0;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  private tearDownPeer(): void {
    for (const conn of this.hostConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.hostConns.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.isHost = false;
    this.localPlayerId = '';
    this.allPlayers.clear();
    this.remotePlayers.clear();
  }

  private parsePacket(raw: unknown): Record<string, unknown> | null {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as Record<string, unknown>;
    }
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  private broadcastToClients(packet: Record<string, unknown>, excludePeerId?: string): void {
    for (const [peerId, conn] of this.hostConns.entries()) {
      if (excludePeerId && peerId === excludePeerId) continue;
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore transient send error
        }
      }
    }
  }

  private sendRoomSnapshotToAll(): void {
    if (!this.room || !this.isHost) return;
    const playersList = Array.from(this.allPlayers.values());
    this.room.players = playersList;
    for (const [peerId, conn] of this.hostConns.entries()) {
      if (!conn.open) continue;
      try {
        conn.send({
          type: 'room_state',
          roomCode: this.room.roomCode,
          playerId: peerId,
          hostId: this.room.hostId,
          players: playersList,
          weather: this.room.weather,
          harvestedAnimalIds: this.room.harvestedAnimalIds,
        });
      } catch {
        // ignore
      }
    }
  }

  private emitRemoteList(): void {
    this.handlers.onRemotePlayersChange(Array.from(this.remotePlayers.values()));
  }

  private handleHostInbound(senderPeerId: string, conn: PeerDataConnectionLike, raw: unknown): void {
    const msg = this.parsePacket(raw);
    if (!msg || !this.room) return;

    if (msg.type === 'join_hello') {
      const color = PLAYER_COLORS[this.allPlayers.size % PLAYER_COLORS.length];
      const joinedPlayer: MultiplayerPlayerState = {
        id: senderPeerId,
        name: String(msg.name || 'Hunter').slice(0, 18),
        color,
        x: Number(msg.x ?? 0),
        y: Number(msg.y ?? 2.1),
        z: Number(msg.z ?? 9.6),
        yaw: Number(msg.yaw ?? 0),
        pitch: 0,
        crouching: false,
        aiming: false,
        grounded: true,
        reloading: false,
        moveSpeed: 0,
        equippedTool: 'rifle_walnut',
        updatedAt: Date.now(),
      };
      this.allPlayers.set(senderPeerId, joinedPlayer);
      this.remotePlayers.set(senderPeerId, joinedPlayer);
      // Send directly to the joining peer immediately (guards against conn.open timing flake)
      try {
        conn.send({
          type: 'room_state',
          roomCode: this.room.roomCode,
          playerId: senderPeerId,
          hostId: this.room.hostId,
          players: Array.from(this.allPlayers.values()),
          weather: this.room.weather,
          harvestedAnimalIds: this.room.harvestedAnimalIds,
        });
      } catch {
        // will retry on conn open
      }
      this.sendRoomSnapshotToAll();
      this.handlers.onRoomChange({ ...this.room, players: Array.from(this.allPlayers.values()) });
      this.emitRemoteList();
      return;
    }

    if (msg.type === 'player_state') {
      const cur = this.allPlayers.get(senderPeerId);
      if (!cur) return;
      const updated: MultiplayerPlayerState = {
        ...cur,
        x: Number(msg.x ?? cur.x),
        y: Number(msg.y ?? cur.y),
        z: Number(msg.z ?? cur.z),
        yaw: Number(msg.yaw ?? cur.yaw),
        pitch: Number(msg.pitch ?? cur.pitch),
        crouching: Boolean(msg.crouching),
        aiming: Boolean(msg.aiming),
        grounded: msg.grounded !== undefined ? Boolean(msg.grounded) : true,
        reloading: Boolean(msg.reloading),
        moveSpeed: Number(msg.moveSpeed ?? 0),
        equippedTool: String(msg.equippedTool || cur.equippedTool || 'rifle_walnut'),
        hatId: typeof msg.hatId === 'string' ? msg.hatId : undefined,
        jacketId: typeof msg.jacketId === 'string' ? msg.jacketId : undefined,
        trousersId: typeof msg.trousersId === 'string' ? msg.trousersId : undefined,
        bootsId: typeof msg.bootsId === 'string' ? msg.bootsId : undefined,
        glovesId: typeof msg.glovesId === 'string' ? msg.glovesId : undefined,
        backpackId: typeof msg.backpackId === 'string' ? msg.backpackId : undefined,
        headShape: (msg.headShape as MultiplayerPlayerState['headShape']) || cur.headShape,
        skinTone: typeof msg.skinTone === 'string' ? msg.skinTone : cur.skinTone,
        updatedAt: Date.now(),
      };
      this.allPlayers.set(senderPeerId, updated);
      this.remotePlayers.set(senderPeerId, updated);
      this.emitRemoteList();
      this.broadcastToClients({ type: 'player_update', player: updated }, senderPeerId);
      return;
    }

    if (msg.type === 'player_shot') {
      const shotEv: RemoteShotEvent = {
        playerId: senderPeerId,
        x: Number(msg.x || 0),
        y: Number(msg.y || 0),
        z: Number(msg.z || 0),
        dx: Number(msg.dx || 0),
        dy: Number(msg.dy || 0),
        dz: Number(msg.dz || -1),
        weaponMode: String(msg.weaponMode || 'rifle_walnut'),
      };
      this.handlers.onRemoteShot(shotEv);
      this.broadcastToClients({ type: 'player_shot', ...shotEv }, senderPeerId);
      return;
    }

    if (msg.type === 'animal_harvested' && typeof msg.animalId === 'string') {
      if (!this.room.harvestedAnimalIds.includes(msg.animalId)) {
        this.room.harvestedAnimalIds.push(msg.animalId);
      }
      const hunterName = this.allPlayers.get(senderPeerId)?.name || 'Teammate';
      this.handlers.onRemoteHarvest(msg.animalId, hunterName);
      this.broadcastToClients(
        { type: 'animal_harvested', animalId: msg.animalId, hunterName },
        senderPeerId
      );
      return;
    }

    if (msg.type === 'weather_sync' && typeof msg.weather === 'string') {
      const w = msg.weather as WeatherCondition;
      this.room.weather = w;
      this.handlers.onRemoteWeather(w);
      this.broadcastToClients({ type: 'weather_changed', weather: w }, senderPeerId);
      return;
    }

    if (msg.type === 'leave_room') {
      this.hostConns.delete(senderPeerId);
      try {
        conn.close();
      } catch {
        // ignore
      }
      this.allPlayers.delete(senderPeerId);
      this.remotePlayers.delete(senderPeerId);
      this.sendRoomSnapshotToAll();
      this.handlers.onRoomChange({ ...this.room, players: Array.from(this.allPlayers.values()) });
      this.emitRemoteList();
    }
  }

  private handleClientInbound(raw: unknown): void {
    const msg = this.parsePacket(raw);
    if (!msg) return;

    if (msg.type === 'error' && typeof msg.message === 'string') {
      this.handlers.onError(msg.message);
      return;
    }

    if (msg.type === 'room_state') {
      const players = Array.isArray(msg.players) ? (msg.players as MultiplayerPlayerState[]) : [];
      const playerId = String(msg.playerId || this.localPlayerId);
      const room: MultiplayerRoomInfo = {
        roomCode: String(msg.roomCode || ''),
        playerId,
        hostId: String(msg.hostId || ''),
        players,
        weather: (msg.weather as WeatherCondition) || 'clear',
        harvestedAnimalIds: Array.isArray(msg.harvestedAnimalIds)
          ? (msg.harvestedAnimalIds as string[])
          : [],
      };
      this.room = room;
      this.remotePlayers.clear();
      for (const p of players) {
        if (p.id !== playerId) {
          this.remotePlayers.set(p.id, p);
        }
      }
      this.handlers.onRoomChange(room);
      this.emitRemoteList();
      return;
    }

    if (msg.type === 'player_update' && msg.player) {
      const p = msg.player as MultiplayerPlayerState;
      if (!this.room || p.id === this.room.playerId) return;
      this.remotePlayers.set(p.id, p);
      this.emitRemoteList();
      return;
    }

    if (msg.type === 'player_shot') {
      this.handlers.onRemoteShot({
        playerId: String(msg.playerId || ''),
        x: Number(msg.x || 0),
        y: Number(msg.y || 0),
        z: Number(msg.z || 0),
        dx: Number(msg.dx || 0),
        dy: Number(msg.dy || 0),
        dz: Number(msg.dz || -1),
        weaponMode: String(msg.weaponMode || 'rifle_walnut'),
      });
      return;
    }

    if (msg.type === 'animal_harvested' && typeof msg.animalId === 'string') {
      if (this.room && !this.room.harvestedAnimalIds.includes(msg.animalId)) {
        this.room.harvestedAnimalIds.push(msg.animalId);
      }
      this.handlers.onRemoteHarvest(msg.animalId, String(msg.hunterName || 'Teammate'));
      return;
    }

    if (msg.type === 'weather_changed' && typeof msg.weather === 'string') {
      const w = msg.weather as WeatherCondition;
      if (this.room) this.room.weather = w;
      this.handlers.onRemoteWeather(w);
    }
  }

  public async createRoom(
    name: string,
    weather: WeatherCondition,
    pos?: { x: number; y: number; z: number; yaw: number }
  ): Promise<void> {
    this.tearDownPeer();
    let PeerCtor: PeerConstructorLike;
    try {
      PeerCtor = await loadPeerJsFromCdn();
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : 'Failed to initialize PeerJS.');
      return;
    }

    const attemptHost = (retriesLeft: number): void => {
      const roomCode = generateShortRoomCode();
      const peerId = `${PEER_PREFIX}${roomCode}`;
      const peer = new PeerCtor(peerId, { config: ICE_CONFIG, debug: 0 });
      this.peer = peer;
      let opened = false;

      const openTimeout = window.setTimeout(() => {
        if (!opened && this.peer === peer) {
          this.tearDownPeer();
          this.handlers.onError('Timed out opening PeerJS room. Check network access.');
        }
      }, 12000);

      peer.on('open', (id: unknown) => {
        if (this.peer !== peer) return;
        opened = true;
        clearTimeout(openTimeout);
        const confirmedId = String(id || peerId);
        this.isHost = true;
        this.localPlayerId = confirmedId;

        const hostPlayer: MultiplayerPlayerState = {
          id: confirmedId,
          name: name.trim().slice(0, 18) || 'Ranger',
          color: PLAYER_COLORS[0],
          x: pos?.x ?? 0,
          y: pos?.y ?? 2.1,
          z: pos?.z ?? 9.6,
          yaw: pos?.yaw ?? 0,
          pitch: 0,
          crouching: false,
          aiming: false,
          grounded: true,
          reloading: false,
          moveSpeed: 0,
          equippedTool: 'rifle_walnut',
          updatedAt: Date.now(),
        };
        this.allPlayers.set(confirmedId, hostPlayer);
        this.room = {
          roomCode,
          playerId: confirmedId,
          hostId: confirmedId,
          players: [hostPlayer],
          weather,
          harvestedAnimalIds: [],
        };
        this.handlers.onRoomChange({ ...this.room });
        this.emitRemoteList();
      });

      peer.on('connection', (rawConn: unknown) => {
        const conn = rawConn as PeerDataConnectionLike;
        this.hostConns.set(conn.peer, conn);
        conn.on('open', () => {
          if (this.room && this.allPlayers.has(conn.peer)) {
            this.sendRoomSnapshotToAll();
          }
        });
        conn.on('data', (data) => this.handleHostInbound(conn.peer, conn, data));
        conn.on('close', () => {
          this.hostConns.delete(conn.peer);
          this.allPlayers.delete(conn.peer);
          this.remotePlayers.delete(conn.peer);
          if (this.room) {
            this.sendRoomSnapshotToAll();
            this.handlers.onRoomChange({
              ...this.room,
              players: Array.from(this.allPlayers.values()),
            });
            this.emitRemoteList();
          }
        });
      });

      peer.on('disconnected', () => {
        const reconnectable = peer as PeerInstanceLike & { reconnect?: () => void };
        if (this.peer === peer && !peer.destroyed) {
          try {
            reconnectable.reconnect?.();
          } catch {
            // ignore transient signaling drop
          }
        }
      });

      peer.on('error', (errRaw: unknown) => {
        const err = errRaw as { type?: string; message?: string };
        clearTimeout(openTimeout);
        if (!opened && err?.type === 'unavailable-id' && retriesLeft > 0) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          attemptHost(retriesLeft - 1);
          return;
        }
        if (!opened) {
          this.tearDownPeer();
          this.handlers.onError(err?.message || 'Could not create PeerJS room.');
        }
      });
    };

    attemptHost(4);
  }

  public async joinRoom(
    name: string,
    roomCode: string,
    pos?: { x: number; y: number; z: number; yaw: number }
  ): Promise<void> {
    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length !== 4) {
      this.handlers.onError('Enter the 4-letter Co-Op room code first.');
      return;
    }

    this.tearDownPeer();
    let PeerCtor: PeerConstructorLike;
    try {
      PeerCtor = await loadPeerJsFromCdn();
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : 'Failed to initialize PeerJS.');
      return;
    }

    const hostPeerId = `${PEER_PREFIX}${cleanCode}`;
    const peer = new PeerCtor(undefined, { config: ICE_CONFIG, debug: 0 });
    this.peer = peer;
    this.isHost = false;

    let connected = false;
    const connectTimeout = window.setTimeout(() => {
      if (!connected && this.peer === peer) {
        this.tearDownPeer();
        this.handlers.onError(`Could not reach Room ${cleanCode}. Confirm Player 1 has created the room.`);
      }
    }, 12000);

    peer.on('open', (myId: unknown) => {
      if (this.peer !== peer) return;
      this.localPlayerId = String(myId || '');
      const conn = peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.peer !== peer) return;
        connected = true;
        clearTimeout(connectTimeout);
        conn.send({
          type: 'join_hello',
          name: name.trim().slice(0, 18) || 'Ranger',
          x: pos?.x ?? 0,
          y: pos?.y ?? 2.1,
          z: pos?.z ?? 9.6,
          yaw: pos?.yaw ?? 0,
        });
      });

      conn.on('data', (data) => this.handleClientInbound(data));

      conn.on('close', () => {
        clearTimeout(connectTimeout);
        if (this.hostConn === conn) {
          this.room = null;
          this.tearDownPeer();
          this.handlers.onRoomChange(null);
          this.emitRemoteList();
          this.handlers.onError('Host closed the Co-Op room.');
        }
      });

      conn.on('error', () => {
        clearTimeout(connectTimeout);
        if (!connected) {
          this.tearDownPeer();
          this.handlers.onError(`Failed to open data channel to Room ${cleanCode}.`);
        }
      });
    });

    peer.on('error', (errRaw: unknown) => {
      const err = errRaw as { type?: string; message?: string };
      clearTimeout(connectTimeout);
      if (err?.type === 'peer-unavailable') {
        this.tearDownPeer();
        this.handlers.onError(`Room ${cleanCode} not found or host is offline.`);
        return;
      }
      if (!connected) {
        this.tearDownPeer();
        this.handlers.onError(err?.message || 'PeerJS connection failed.');
      }
    });
  }

  public leaveRoom(): void {
    if (!this.isHost && this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'leave_room' });
      } catch {
        // ignore
      }
    }
    this.room = null;
    this.tearDownPeer();
    this.handlers.onRoomChange(null);
    this.emitRemoteList();
  }

  public sendPlayerState(
    state: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      crouching: boolean;
      aiming: boolean;
      grounded?: boolean;
      reloading?: boolean;
      moveSpeed?: number;
      equippedTool: string;
      hatId?: string;
      jacketId?: string;
      trousersId?: string;
      bootsId?: string;
      glovesId?: string;
      backpackId?: string;
      headShape?: 'round' | 'oval' | 'square';
      skinTone?: string;
    },
    force = false
  ): void {
    if (!this.room) return;
    const now = performance.now();
    if (!force && now - this.lastStateSentAt < 65) return; // ~15 Hz
    this.lastStateSentAt = now;

    if (this.isHost) {
      const hostCur = this.allPlayers.get(this.localPlayerId);
      if (hostCur) {
        const updated: MultiplayerPlayerState = {
          ...hostCur,
          ...state,
          updatedAt: Date.now(),
        };
        this.allPlayers.set(this.localPlayerId, updated);
        this.broadcastToClients({ type: 'player_update', player: updated });
      }
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'player_state', ...state });
    }
  }

  public sendShot(shot: {
    x: number;
    y: number;
    z: number;
    dx: number;
    dy: number;
    dz: number;
    weaponMode: string;
  }): void {
    if (!this.room) return;
    if (this.isHost) {
      this.broadcastToClients({
        type: 'player_shot',
        playerId: this.localPlayerId,
        ...shot,
      });
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'player_shot', ...shot });
    }
  }

  public sendHarvest(animalId: string): void {
    if (!this.room) return;
    if (!this.room.harvestedAnimalIds.includes(animalId)) {
      this.room.harvestedAnimalIds.push(animalId);
    }
    if (this.isHost) {
      const hunterName = this.allPlayers.get(this.localPlayerId)?.name || 'Host';
      this.broadcastToClients({ type: 'animal_harvested', animalId, hunterName });
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'animal_harvested', animalId });
    }
  }

  public sendWeather(weather: WeatherCondition): void {
    if (!this.room) return;
    this.room.weather = weather;
    if (this.isHost) {
      this.broadcastToClients({ type: 'weather_changed', weather });
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'weather_sync', weather });
    }
  }

  public getRoom(): MultiplayerRoomInfo | null {
    return this.room;
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
