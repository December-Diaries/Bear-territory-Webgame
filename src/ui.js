import { FORMS, FORM_ORDER, MAX_DAYS, ANIMALS, MAX_TRUST } from './config.js';
import { clamp } from './utils.js';

function $(id) {
  return document.getElementById(id);
}

function hexToRgba(hex, a) {
  const n = typeof hex === 'number' ? hex : parseInt(String(hex).replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

const FORM_PASSIVES = {
  grizzly: 'Sturdy hide: takes 25% less damage.',
  polar: 'Chill aura: slows nearby zombies.',
  black: 'Fastest paws and quickest swipes.',
};

const REWARD_TAGS = {
  honey: 'Gift of Vitality',
  thickhide: 'Gift of Vitality',
  salmon: 'Gift of Vitality',
  regen: 'Gift of Vitality',
  claws: 'Gift of the Hunt',
  stride: 'Gift of the Hunt',
  breath: 'Gift of the Hunt',
  pelt: 'Gift of the Hunt',
  quake: 'Gift of the Grizzly',
  frost: 'Gift of the Polar',
  shadow: 'Gift of the Black Bear',
  blessing: 'Gift of Alliance',
};

const TOAST_COLORS = {
  info: '#f0b565',
  good: '#9ed58c',
  gold: '#f6d47a',
  danger: '#e2695a',
};

// Inline line-art icons so rewards never depend on system emoji fonts.
const REWARD_ICONS = {
  honey: '<path d="M8 10h12l-1.4 10h-9.2L8 10z"/><path d="M10 10V8a4 4 0 018 0v2"/><path d="M10 15h8"/>',
  thickhide: '<path d="M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  claws: '<path d="M7 5c-1 5 0 9 2 13"/><path d="M12 4c-1 5 0 10 2 14"/><path d="M17 5c-1 4 0 8 2 12"/>',
  stride: '<path d="M3 8h10a3 3 0 10-3-3"/><path d="M3 13h16a3 3 0 11-3 3"/><path d="M3 18h7"/>',
  breath: '<path d="M5 16a4 4 0 012-7 5 5 0 019-1 4 4 0 011 8H5z"/><path d="M12 16v4"/><path d="M9 20h6"/>',
  quake: '<path d="M3 20l7-12 4 7 2-3 5 8H3z"/><path d="M11 14l-2 3 3 1-2 2"/>',
  frost: '<path d="M12 3v18"/><path d="M4 7.5l16 9"/><path d="M20 7.5l-16 9"/><path d="M9.5 5L12 7l2.5-2M9.5 19l2.5-2 2.5 2"/>',
  shadow: '<path d="M20 15.5A8.5 8.5 0 019.5 4.8a8.5 8.5 0 1010.5 10.7z"/>',
  blessing: '<path d="M5 20c0-8 5.5-14 15-14 0 8.5-5.5 14-15 14z"/><path d="M5 20c3.5-5.5 7.5-8.5 11-10"/>',
  pelt: '<rect x="5" y="4" width="14" height="16" rx="4"/><path d="M9 9h6M9 13h6M9 17h4"/>',
  regen: '<path d="M12 21v-8"/><path d="M12 13C6 13 4 9 4 6c4 0 8 2 8 7z"/><path d="M12 15c0-4 3-7 8-7 0 4-3 7-8 7z"/>',
  salmon: '<path d="M3 12c3-4 7-6 11-5 3 1 5 3 6 5-1 2-3 4-6 5-4 1-8-1-11-5z"/><path d="M5 12L2 16M5 12L2 8"/><circle cx="16" cy="11.2" r="0.8"/>',
};

function iconSvg(id) {
  const inner = REWARD_ICONS[id] || REWARD_ICONS.blessing;
  return `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: $('hud'),
      day: $('hud-day'),
      phase: $('hud-phase'),
      wave: $('hud-wave'),
      enemies: $('hud-enemies'),
      wavePips: $('wave-pips'),
      formCards: $('form-cards'),
      hpText: $('hud-hp-text'),
      hpFill: $('hud-hp-fill'),
      hpBar: document.querySelector('.hp-bar'),
      regen: $('hud-regen'),
      alliesPanel: $('allies-panel'),
      alliesList: $('allies-list'),
      toasts: $('toasts'),
      banner: $('banner'),
      bannerKicker: $('banner-kicker'),
      bannerTitle: $('banner-title'),
      bannerSub: $('banner-sub'),
      channelPrompt: $('channel-prompt'),
      channelAnimal: $('channel-animal'),
      channelCalm: $('channel-calm'),
      channelCorrupt: $('channel-corrupt'),
      damageFlash: $('damage-flash'),
      btnMute: $('btn-mute'),
      start: $('overlay-start'),
      startForms: $('start-forms'),
      reward: $('overlay-reward'),
      rewardEyebrow: $('reward-eyebrow'),
      rewardCard: $('reward-card'),
      rewardIcon: $('reward-icon'),
      rewardTitle: $('reward-title'),
      rewardDesc: $('reward-desc'),
      rewardTag: $('reward-tag'),
      rewardAllies: $('reward-allies'),
      btnReward: $('btn-reward'),
      pause: $('overlay-pause'),
      defeat: $('overlay-defeat'),
      defeatStats: $('defeat-stats'),
      defeatLore: $('defeat-lore'),
      victory: $('overlay-victory'),
      victoryStats: $('victory-stats'),
      victoryGift: $('victory-gift'),
      victoryGiftIcon: $('victory-gift-icon'),
      victoryGiftTitle: $('victory-gift-title'),
      victoryGiftDesc: $('victory-gift-desc'),
    };

    this.cardEls = new Map();
    this.pipsTotal = 0;
    this.alliesSig = '';
    this.bannerTimer = null;
    this.damageTimer = null;
    this.lastDayText = '';
    this.lastPhase = '';
    this.lastWave = '';
    this.lastEnemies = '';
    this.lastHpText = '';
    this.channelKey = '';
    this.toasts = [];

    this._buildFormCards();
    this._buildStartForms();
    this._bind();
  }

  _bind() {
    const g = this.game;
    $('btn-start').addEventListener('click', () => g.uiClickStart());
    this.el.btnReward.addEventListener('click', () => g.uiClickReward());
    $('btn-resume').addEventListener('click', () => g.resume());
    $('btn-pause').addEventListener('click', () => g.pause());
    $('btn-pause-restart').addEventListener('click', () => g.uiClickRestart());
    $('btn-defeat-restart').addEventListener('click', () => g.uiClickRestart());
    $('btn-victory-restart').addEventListener('click', () => g.uiClickRestart());
    this.el.btnMute.addEventListener('click', () => g.toggleMute());
  }

  _buildFormCards() {
    this.el.formCards.innerHTML = '';
    this.cardEls.clear();
    for (const id of FORM_ORDER) {
      const form = FORMS[id];
      const card = document.createElement('div');
      card.className = 'form-card';
      card.dataset.form = id;
      card.style.setProperty('--form-color', form.css);
      card.style.setProperty('--form-glow', hexToRgba(form.glow, 0.36));
      card.innerHTML = `
        <div class="fc-top">
          <span class="fc-key">${form.key}</span>
          <span class="fc-swatch"></span>
          <span class="fc-name">${form.name}</span>
        </div>
        <div class="fc-title">${form.title}</div>
        <div class="fc-ability">
          <div class="fc-ability-name">${form.abilityName}</div>
          <div class="fc-ability-desc">${form.abilityDesc}</div>
          <div class="fc-cd ready"><i></i></div>
        </div>
      `;
      card.addEventListener('click', () => {
        if (this.game.state === 'playing' && this.game.player.alive) {
          this.game.player.setForm(id);
        }
      });
      this.el.formCards.appendChild(card);
      this.cardEls.set(id, { card, cdFill: card.querySelector('.fc-cd i'), cd: card.querySelector('.fc-cd') });
    }
  }

  _buildStartForms() {
    this.el.startForms.innerHTML = '';
    for (const id of FORM_ORDER) {
      const form = FORMS[id];
      const row = document.createElement('div');
      row.className = 'fi-row';
      row.style.setProperty('--fi-color', form.css);
      row.style.setProperty('--fi-glow', hexToRgba(form.glow, 0.45));
      row.innerHTML = `
        <div class="fi-swatch"></div>
        <div class="fi-text">
          <b>${form.name}</b> <span class="fi-title">${form.title}</span><br>
          <span class="fi-ability">${form.abilityName}</span> — ${form.abilityDesc}
          <span class="dim">${FORM_PASSIVES[id]}</span>
        </div>
      `;
      this.el.startForms.appendChild(row);
    }
  }

  // ------------------------------------------------------------------ overlays

  hideAllOverlays() {
    for (const key of ['start', 'reward', 'pause', 'defeat', 'victory']) {
      this.el[key].classList.add('hidden');
    }
  }

  showStart() {
    this.hideAllOverlays();
    this.el.start.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
  }

  showHud(show = true) {
    this.el.hud.classList.toggle('hidden', !show);
  }

  showPause() {
    this.el.pause.classList.remove('hidden');
  }

  hidePause() {
    this.el.pause.classList.add('hidden');
  }

  showReward({ day, reward, allyNotes = [], isFinal = false }) {
    this.hideAllOverlays();
    this.el.rewardEyebrow.textContent = `Dawn breaks — Day ${day} survived`;
    this.el.rewardCard.style.setProperty('--reward-color', reward.color);
    this.el.rewardIcon.innerHTML = iconSvg(reward.id);
    this.el.rewardTitle.textContent = reward.title;
    this.el.rewardDesc.textContent = reward.desc;
    this.el.rewardTag.textContent = REWARD_TAGS[reward.id] || 'Gift of the Forest';
    this.el.rewardAllies.innerHTML = allyNotes
      .map((line) => `<div class="reward-ally-line">${line}</div>`)
      .join('');
    this.el.btnReward.textContent = isFinal ? 'See What the Forest Became' : `Continue to Day ${day + 1}`;

    // replay the card pop animation
    const card = this.el.rewardCard;
    card.style.animation = 'none';
    void card.offsetHeight;
    card.style.animation = '';

    this.el.reward.classList.remove('hidden');
  }

  showVictory(stats, finalReward) {
    this.hideAllOverlays();
    this.el.victoryStats.innerHTML = this._statsHtml(stats);
    this.el.victoryGiftIcon.innerHTML = iconSvg(finalReward.id);
    this.el.victoryGiftTitle.textContent = finalReward.title;
    this.el.victoryGiftDesc.textContent = finalReward.desc;
    this.el.victoryGift.style.setProperty('--reward-color', finalReward.color);
    this.el.victory.classList.remove('hidden');
  }

  showDefeat(stats, lore) {
    this.hideAllOverlays();
    this.el.defeatStats.innerHTML = this._statsHtml(stats);
    if (lore) this.el.defeatLore.textContent = lore;
    this.el.defeat.classList.remove('hidden');
  }

  _statsHtml(stats) {
    return stats
      .map((s) => `<div class="stat"><b>${s.value}</b><span>${s.label}</span></div>`)
      .join('');
  }

  // -------------------------------------------------------------------- toasts

  toast(text, kind = 'info', duration = 3.4) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--toast-color', TOAST_COLORS[kind] || TOAST_COLORS.info);
    el.textContent = text;
    this.el.toasts.appendChild(el);
    while (this.el.toasts.children.length > 4) {
      this.el.toasts.firstChild.remove();
    }
    const timer = setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 420);
    }, duration * 1000);
    this.toasts.push({ el, timer });
  }

  clearToasts() {
    for (const t of this.toasts) {
      clearTimeout(t.timer);
      t.el.remove();
    }
    this.toasts = [];
  }

  // -------------------------------------------------------------------- banner

  banner(kicker, title, sub = '', duration = 3.2) {
    this.el.bannerKicker.textContent = kicker;
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub;
    this.el.banner.classList.remove('hidden');
    requestAnimationFrame(() => this.el.banner.classList.add('show'));
    clearTimeout(this.bannerTimer);
    if (duration > 0) {
      this.bannerTimer = setTimeout(() => this.hideBanner(), duration * 1000);
    }
  }

  hideBanner() {
    clearTimeout(this.bannerTimer);
    this.el.banner.classList.remove('show');
    setTimeout(() => {
      if (!this.el.banner.classList.contains('show')) this.el.banner.classList.add('hidden');
    }, 500);
  }

  // -------------------------------------------------------------- small things

  onFormChanged(formId) {
    const entry = this.cardEls.get(formId);
    if (!entry) return;
    entry.card.classList.remove('morphing');
    void entry.card.offsetWidth;
    entry.card.classList.add('morphing');
    setTimeout(() => entry.card.classList.remove('morphing'), 560);
  }

  flashDamage(strength) {
    this.el.damageFlash.style.opacity = String(strength);
    clearTimeout(this.damageTimer);
    this.damageTimer = setTimeout(() => {
      this.el.damageFlash.style.opacity = '0';
    }, 130);
  }

  spawnFloat(pos, text, kind = '') {
    this.game.fx.damageText(pos, text, kind);
  }

  setMuted(muted) {
    this.el.btnMute.classList.toggle('muted', muted);
    this.el.btnMute.title = muted ? 'Unmute (M)' : 'Mute (M)';
  }

  updateChannelPrompt(target, player) {
    if (!target) {
      if (this.channelKey !== '') {
        this.el.channelPrompt.classList.add('hidden');
        this.channelKey = '';
      }
      return;
    }
    const key = `${target.name}`;
    if (key !== this.channelKey) {
      this.channelKey = key;
      this.el.channelAnimal.textContent = target.name;
    }
    this.el.channelPrompt.classList.remove('hidden');
    this.el.channelCalm.style.width = `${clamp(target.calm / 100, 0, 1) * 100}%`;
    this.el.channelCorrupt.style.width = `${clamp(target.corruption / 100, 0, 1) * 100}%`;
  }

  // --------------------------------------------------------------- hud refresh

  updateHud() {
    const g = this.game;
    const p = g.player;
    const wm = g.waveManager;

    // day
    const dayText = `Day ${g.day}`;
    if (dayText !== this.lastDayText) {
      this.lastDayText = dayText;
      this.el.day.textContent = dayText;
    }

    // phase
    const phaseText = g.phaseLabel || 'Night';
    if (phaseText !== this.lastPhase) {
      this.lastPhase = phaseText;
      this.el.phase.textContent = phaseText;
    }

    // wave
    let waveText = 'Quiet dusk';
    let enemies = 0;
    if (g.dayEnding) {
      waveText = 'Dawn';
      enemies = 0;
    } else if (wm) {
      const aliveZombies = g.zombies.reduce((n, z) => n + (z.alive ? 1 : 0), 0);
      enemies = wm.pendingSpawns + aliveZombies;
      if (wm.waveIndex >= 0) waveText = `Wave ${wm.waveIndex + 1} / ${wm.totalWaves}`;
      else waveText = 'Quiet dusk';
    }
    if (waveText !== this.lastWave) {
      this.lastWave = waveText;
      this.el.wave.textContent = waveText;
    }
    const enemyText = g.dayEnding
      ? 'Territory safe'
      : `${enemies} threat${enemies === 1 ? '' : 's'} remain`;
    if (enemyText !== this.lastEnemies) {
      this.lastEnemies = enemyText;
      this.el.enemies.textContent = enemyText;
    }

    // wave pips
    if (wm) {
      if (this.pipsTotal !== wm.totalWaves) {
        this.pipsTotal = wm.totalWaves;
        this.el.wavePips.innerHTML = Array.from({ length: wm.totalWaves }, () => '<i></i>').join('');
      }
      const pips = this.el.wavePips.children;
      for (let i = 0; i < pips.length; i++) {
        let cls = 'upcoming';
        if (i < wm.waveIndex) cls = 'cleared';
        else if (i === wm.waveIndex) cls = 'active';
        if (g.dayEnding) cls = 'cleared';
        if (pips[i].className !== cls) pips[i].className = cls;
      }
    }

    // health
    const ratio = clamp(p.hp / p.maxHp, 0, 1);
    this.el.hpFill.style.width = `${ratio * 100}%`;
    const hpText = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
    if (hpText !== this.lastHpText) {
      this.lastHpText = hpText;
      this.el.hpText.textContent = hpText;
    }
    this.el.hpBar.classList.toggle('low', ratio < 0.3);
    if (p.regen > 0) {
      this.el.regen.classList.remove('hidden');
      this.el.regen.textContent = `Regrowth +${p.regen.toFixed(1)}/s`;
    } else {
      this.el.regen.classList.add('hidden');
    }

    // form cards
    const cdMax = p.getAbilityCdMax();
    const cdFrac = cdMax > 0 ? clamp(1 - p.abilityTimer / cdMax, 0, 1) : 1;
    for (const [id, entry] of this.cardEls) {
      entry.card.classList.toggle('active', id === p.formId);
      entry.cdFill.style.width = `${cdFrac * 100}%`;
      entry.cd.classList.toggle('ready', cdFrac >= 0.999);
    }

    // allies panel
    this._updateAllies(g);
  }

  _updateAllies(g) {
    const roster = g.roster;
    if (!roster || roster.length === 0) {
      if (this.alliesSig !== 'empty') {
        this.alliesSig = 'empty';
        this.el.alliesPanel.classList.add('hidden');
      }
      return;
    }
    const sig = roster
      .map((e) => `${e.id}:${e.trust}:${e.joinDay}:${e.downedToday ? 1 : 0}`)
      .join('|') + `|d${g.day}`;
    if (sig === this.alliesSig) return;
    this.alliesSig = sig;

    this.el.alliesPanel.classList.remove('hidden');
    const rows = roster.map((e) => {
      const def = ANIMALS[e.species];
      const pending = e.joinDay > g.day;
      const down = !!e.downedToday;
      const cls = pending ? 'pending' : down ? 'down' : '';
      const speciesText = pending
        ? `${def.name} · joins next night`
        : down
          ? `${def.name} · returns at dawn`
          : def.name;
      const trust = '★'.repeat(clamp(e.trust, 1, MAX_TRUST));
      return `<div class="ally-row ${cls}" style="--ally-color:${def.css}">
        <span class="ally-dot"></span>
        <span class="ally-name">${e.name}</span>
        <span class="ally-species">${speciesText}</span>
        <span class="ally-trust">${trust}</span>
      </div>`;
    }).join('');
    this.el.alliesList.innerHTML = rows;
  }

  resetRunUi() {
    this.clearToasts();
    this.hideBanner();
    this.alliesSig = '';
    this.pipsTotal = 0;
    this.lastDayText = '';
    this.lastPhase = '';
    this.lastWave = '';
    this.lastEnemies = '';
    this.lastHpText = '';
    this.channelKey = '';
    this.el.channelPrompt.classList.add('hidden');
  }
}
