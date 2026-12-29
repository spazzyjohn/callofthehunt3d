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

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private room: MultiplayerRoomInfo | null = null;
  private remotePlayers = new Map<string, MultiplayerPlayerState>();
  private handlers: MultiplayerClientHandlers;
  private lastStateSentAt = 0;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }

    return new Promise((resolve, reject) => {
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
      }
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      const onOpen = () => {
        ws.removeEventListener('error', onErr);
        resolve(ws);
      };
      const onErr = () => {
        ws.removeEventListener('open', onOpen);
        reject(new Error('Could not connect to multiplayer server.'));
      };
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onErr);

      ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          if (this.room) {
            this.room = null;
            this.remotePlayers.clear();
            this.handlers.onRoomChange(null);
            this.handlers.onRemotePlayersChange([]);
          }
        }
      };
    });
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'error' && typeof msg.message === 'string') {
      this.handlers.onError(msg.message);
      return;
    }

    if (msg.type === 'left_room') {
      this.room = null;
      this.remotePlayers.clear();
      this.handlers.onRoomChange(null);
      this.handlers.onRemotePlayersChange([]);
      return;
    }

    if (msg.type === 'room_state') {
      const players = Array.isArray(msg.players) ? (msg.players as MultiplayerPlayerState[]) : [];
      const playerId = String(msg.playerId || '');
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
      this.handlers.onRemotePlayersChange(Array.from(this.remotePlayers.values()));
      return;
    }

    if (msg.type === 'player_update' && msg.player) {
      const p = msg.player as MultiplayerPlayerState;
      if (!this.room || p.id === this.room.playerId) return;
      this.remotePlayers.set(p.id, p);
      this.handlers.onRemotePlayersChange(Array.from(this.remotePlayers.values()));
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
      if (this.room) {
        this.room.weather = w;
      }
      this.handlers.onRemoteWeather(w);
    }
  }

  public async createRoom(
    name: string,
    weather: WeatherCondition,
    pos?: { x: number; y: number; z: number; yaw: number }
  ): Promise<void> {
    try {
      const ws = await this.ensureSocket();
      ws.send(
        JSON.stringify({
          type: 'create_room',
          name,
          weather,
          x: pos?.x ?? 0,
          y: pos?.y ?? 1.9,
          z: pos?.z ?? 3.8,
          yaw: pos?.yaw ?? Math.PI,
        })
      );
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : 'Connection failed.');
    }
  }

  public async joinRoom(
    name: string,
    roomCode: string,
    pos?: { x: number; y: number; z: number; yaw: number }
  ): Promise<void> {
    try {
      const ws = await this.ensureSocket();
      ws.send(
        JSON.stringify({
          type: 'join_room',
          name,
          roomCode,
          x: pos?.x ?? 0,
          y: pos?.y ?? 1.9,
          z: pos?.z ?? 3.8,
          yaw: pos?.yaw ?? Math.PI,
        })
      );
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : 'Connection failed.');
    }
  }

  public leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    this.room = null;
    this.remotePlayers.clear();
    this.handlers.onRoomChange(null);
    this.handlers.onRemotePlayersChange([]);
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
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastStateSentAt < 65) return; // ~15 Hz
    this.lastStateSentAt = now;
    this.ws.send(JSON.stringify({ type: 'player_state', ...state }));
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
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'player_shot', ...shot }));
  }

  public sendHarvest(animalId: string): void {
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'animal_harvested', animalId }));
  }

  public sendWeather(weather: WeatherCondition): void {
    if (!this.room || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'weather_sync', weather }));
  }

  public getRoom(): MultiplayerRoomInfo | null {
    return this.room;
  }

  public dispose(): void {
    this.leaveRoom();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
