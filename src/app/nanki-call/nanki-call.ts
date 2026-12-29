import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { GameStateService } from '../services/game-state.service';
import { ChatTopicChip, NpcChatService } from '../services/npc-chat.service';

interface CallMessage {
  sender: 'player' | 'ai' | 'system';
  text: string;
  minutesSpent?: number;
}

@Component({
  selector: 'app-nanki-call',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './nanki-call.html',
  styleUrl: './nanki-call.css',
})
export class NankiCall implements OnInit, OnDestroy {
  @Output() hangUp = new EventEmitter<void>();

  flags: Record<string, any> = {};
  messages: CallMessage[] = [];
  askedTopicIds: string[] = [];
  wordInput = '';
  private subs: Subscription[] = [];

  constructor(
    private gameState: GameStateService,
    private npcChat: NpcChatService
  ) {}

  ngOnInit(): void {
    this.flags = this.gameState.loadFlags();
    this.subs.push(
      this.gameState.flagsUpdated$.subscribe((latest) => {
        this.flags = { ...latest };
      }),
      this.gameState.externalChange$.subscribe(() => {
        this.flags = this.gameState.loadFlags();
      })
    );
    this.npcChat.loadDataset().subscribe({
      next: () => this.startCall(),
      error: () => this.startCall(),
    });
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  private startCall(): void {
    this.askedTopicIds = [];
    this.messages = [
      {
        sender: 'system',
        text: '📞 0120-xxx-xxx（南紀交通 深夜お客様サポート）に接続しました',
      },
      {
        sender: 'ai',
        text: this.npcChat.getOpeningMessage('ai_operator', this.flags),
      },
    ];
    this.scrollLog();
  }

  readonly trackChipById = (_index: number, chip: ChatTopicChip) => chip.id;

  get chips(): ChatTopicChip[] {
    return this.npcChat.getChips({
      npcId: 'ai_operator',
      flags: this.flags,
      askedTopicIds: this.askedTopicIds,
    });
  }

  get remainingMinutes(): number | null {
    return this.gameState.getRemainingBreakMinutes(this.flags);
  }

  get isTimeUp(): boolean {
    const rem = this.remainingMinutes;
    if (rem === null) return false;
    const hasAppReminder =
      this.flags['installed_app'] === true && this.flags['seat_registered'] === true;
    return rem <= (hasAppReminder ? 2 : 5);
  }

  sendChip(chip: ChatTopicChip): void {
    if (this.isTimeUp) return;
    this.messages.push({ sender: 'player', text: `「${chip.displayWord}」について話す` });
    const res = this.npcChat.askByTopicId(
      { npcId: 'ai_operator', flags: this.flags, askedTopicIds: this.askedTopicIds },
      chip.id
    );
    this.applyResponse(res);
  }

  sendWord(): void {
    const raw = this.wordInput.trim().replace(/^[「『"']+|[」』"']+$/g, '').trim();
    const cleaned = this.npcChat.cleanWord(raw);
    if (!raw || this.isTimeUp) return;
    this.wordInput = '';
    this.messages.push({ sender: 'player', text: `「${raw}」` });
    const res = this.npcChat.askWord(
      { npcId: 'ai_operator', flags: this.flags, askedTopicIds: this.askedTopicIds },
      cleaned || raw
    );
    this.applyResponse(res);
    this.focusWordInput();
  }

  private focusWordInput(): void {
    if (this.isTimeUp) return;
    setTimeout(() => {
      if (this.isTimeUp) return;
      const input = document.querySelector('.call-word-wrap input') as HTMLInputElement | null;
      if (input && !input.disabled) {
        input.focus();
      }
    }, 45);
  }

  private applyResponse(res: {
    reply: string;
    topicId?: string;
    minutesSpent: number;
  }): void {
    if (res.topicId && !this.askedTopicIds.includes(res.topicId)) {
      this.askedTopicIds.push(res.topicId);
    }
    if (res.minutesSpent > 0) {
      this.gameState.advanceSaTimer(res.minutesSpent);
      this.flags = this.gameState.loadFlags();
    }
    this.messages.push({
      sender: 'ai',
      text: res.reply,
      minutesSpent: res.minutesSpent,
    });
    if (this.isTimeUp) {
      this.messages.push({
        sender: 'system',
        text: '⏱️ 発車時刻が迫っている。これ以上このAIと話している余裕はない！',
      });
    }
    this.scrollLog();
  }

  onHangUp(): void {
    this.hangUp.emit();
  }

  private scrollLog(): void {
    setTimeout(() => {
      const el = document.querySelector('.call-log');
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }
}
