import React, { useEffect, useMemo, useState } from 'react';
import mascot from '../../assets/savvy-scout-mascot.png';
import DealSearchModeSelector from './DealSearchModeSelector';
import {
  HUNT_CATEGORIES,
  HUNT_INTENTS,
  categoryShortcutLabel,
  huntQuestionsFor,
  inferHuntCategory,
} from '../../lib/savvyHuntQuestions';
import { HUNT_CONDITIONS, suggestionsForField } from '../../lib/huntCatalog';
import ebayService from '../../services/ebayService';
import '../../styles/SavvyHunt.css';

const ICONS = {
  sneakers: '👟',
  fashion: '👕',
  watches: '⌚',
  gaming: '🎮',
  'pc-builds': '🖥️',
  'bmw-parts': '🚗',
  collectibles: '🃏',
  cameras: '📷',
  audio: '🎧',
  luxury: '👜',
  'home-tech': '📺',
  'random-finds': '✨',
};

function playPackDrop() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    /* Autoplay or audio devices can reject this. The animation still completes. */
  }
}

function SealedPackArt() {
  return (
    <span className="savvy-hunt__pack" aria-hidden>
      <span className="savvy-hunt__pack-seal">SEALED</span>
      <span className="savvy-hunt__pack-brand">FINAL10</span>
      <span className="savvy-hunt__pack-label">Savvy Deal Pack</span>
    </span>
  );
}

export function SavvyHuntSearch({
  value,
  onChange,
  onSubmit,
  onCategory,
}) {
  return (
    <section className="savvy-hunt savvy-hunt--search">
      <p className="savvy-hunt__kicker">The Savvy Hunt</p>
      <h1>What are you hunting today?</h1>
      <p className="savvy-hunt__lead">Describe any product the way you would say it.</p>
      <form
        className="savvy-hunt__search"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Jordan 4, PS5, Rolex, RTX 4090…"
          aria-label="What are you hunting today?"
          autoFocus
        />
        <button type="submit" disabled={!String(value || '').trim()}>
          Hunt
        </button>
      </form>
      <div className="savvy-hunt__shortcuts" role="list">
        {HUNT_CATEGORIES.map((category) => (
          <button
            key={category.id}
            type="button"
            role="listitem"
            className="savvy-hunt__shortcut"
            onClick={() => onCategory(category)}
          >
            <span aria-hidden>{ICONS[category.id] || '✦'}</span>
            {categoryShortcutLabel(category)}
          </button>
        ))}
      </div>
    </section>
  );
}

export function SavvyHuntCustomize({
  query,
  categoryId,
  selections,
  onSelectionsChange,
  intent,
  onIntentChange,
  mode,
  onModeChange,
  showAdvanced,
  onToggleAdvanced,
  onSkip,
  onHunt,
}) {
  const category = HUNT_CATEGORIES.find((row) => row.id === categoryId) || inferHuntCategory(query);
  const questions = useMemo(() => huntQuestionsFor(category, 3), [category]);
  const [liveAspects, setLiveAspects] = useState({});

  useEffect(() => {
    if (!category?.ebayCategoryId) {
      setLiveAspects({});
      return undefined;
    }
    let cancelled = false;
    ebayService.getCategoryAspects(category.ebayCategoryId)
      .then((payload) => {
        if (cancelled) return;
        const byField = {};
        for (const field of category.fields || []) {
          if (!field.aspectName) continue;
          const match = (payload?.aspects || []).find(
            (aspect) => String(aspect.name || '').toLowerCase() === field.aspectName.toLowerCase()
          );
          if (match?.values?.length) byField[field.id] = match.values;
        }
        setLiveAspects(byField);
      })
      .catch(() => {
        if (!cancelled) setLiveAspects({});
      });
    return () => {
      cancelled = true;
    };
  }, [category]);

  const setField = (id, value) => onSelectionsChange({ ...selections, [id]: value });
  const advancedFields = (category?.fields || []).filter(
    (field) => !questions.some((question) => question.id === field.id)
  );

  const renderField = (field) => {
    const suggestions = suggestionsForField(field, selections, liveAspects[field.id]);
    const listId = `savvy-hunt-${field.id}`;
    if (field.type === 'select' && field.id === 'conditionPref') {
      return (
        <label key={field.id} className="savvy-hunt__field">
          <span>{field.label}</span>
          <input
            type="text"
            list={listId}
            value={selections[field.id] || ''}
            placeholder="Any condition"
            maxLength={40}
            onChange={(event) => setField(field.id, event.target.value)}
          />
          <datalist id={listId}>
            {(field.options || []).map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </label>
      );
    }
    return (
      <label key={field.id} className="savvy-hunt__field">
        <span>{field.label}</span>
        <input
          type="text"
          list={suggestions.length ? listId : undefined}
          value={selections[field.id] || ''}
          placeholder="Optional — type anything"
          maxLength={60}
          onChange={(event) => setField(field.id, event.target.value)}
        />
        {suggestions.length ? (
          <datalist id={listId}>
            {suggestions.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        ) : null}
      </label>
    );
  };

  return (
    <section className="savvy-hunt savvy-hunt--customize">
      <div className="savvy-hunt__ask">
        <img src={mascot} alt="" className="savvy-hunt__scout savvy-hunt__scout--ask" />
        <div>
          <p className="savvy-hunt__kicker">Savvy Scout</p>
          <h1>A few optional details</h1>
          <p className="savvy-hunt__lead">
            Hunting <strong>{query}</strong>. Answer what you know, or skip straight to live listings.
          </p>
        </div>
      </div>

      <fieldset className="savvy-hunt__intent">
        <legend>What is this hunt for?</legend>
        <div className="savvy-hunt__intent-grid">
          {HUNT_INTENTS.map((option) => (
            <label key={option.id} className={intent === option.id ? 'is-selected' : ''}>
              <input
                type="radio"
                name="savvy-hunt-intent"
                value={option.id}
                checked={intent === option.id}
                onChange={() => onIntentChange(option.id)}
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      {questions.length ? (
        <div className="savvy-hunt__questions">
          {questions.map(renderField)}
        </div>
      ) : (
        <p className="savvy-hunt__lead">No category-specific questions for this search. You can still set a budget in Advanced Filters.</p>
      )}

      <div className="savvy-hunt__actions">
        <button type="button" className="savvy-hunt__primary" onClick={onHunt}>
          Hunt my deals
        </button>
        <button type="button" className="savvy-hunt__ghost" onClick={onSkip}>
          Skip questions
        </button>
        <button type="button" className="savvy-hunt__ghost" aria-expanded={showAdvanced} onClick={onToggleAdvanced}>
          Advanced filters
        </button>
      </div>

      {showAdvanced ? (
        <div className="savvy-hunt__advanced">
          <div className="savvy-hunt__questions">
            {advancedFields.map(renderField)}
            <label className="savvy-hunt__field">
              <span>Minimum budget</span>
              <input
                type="text"
                inputMode="decimal"
                value={selections.minPrice || ''}
                placeholder="Optional"
                onChange={(event) => setField('minPrice', event.target.value)}
              />
            </label>
            <label className="savvy-hunt__field">
              <span>Maximum budget</span>
              <input
                type="text"
                inputMode="decimal"
                value={selections.maxPrice || ''}
                placeholder="Optional"
                onChange={(event) => setField('maxPrice', event.target.value)}
              />
            </label>
            <label className="savvy-hunt__field">
              <span>Listing condition</span>
              <select
                value={selections.conditionIds || ''}
                onChange={(event) => setField('conditionIds', event.target.value)}
              >
                {HUNT_CONDITIONS.map((row) => (
                  <option key={row.id || 'any'} value={row.id}>{row.label}</option>
                ))}
              </select>
            </label>
          </div>
          <DealSearchModeSelector
            mode={mode}
            onChange={onModeChange}
            className="savvy-hunt__modes"
            variant="advanced"
          />
        </div>
      ) : null}
    </section>
  );
}

export function SavvyHuntSearching({ query }) {
  return (
    <section className="savvy-hunt savvy-hunt--searching" role="status" aria-live="polite">
      <div className="savvy-hunt__scan-ring">
        <img src={mascot} alt="" className="savvy-hunt__scout" />
      </div>
      <h1>Savvy Scout is searching</h1>
      <p className="savvy-hunt__lead">{query ? `Looking for ${query}` : 'Checking the live marketplace'}</p>
    </section>
  );
}

export function SavvyHuntDelivery({ listingCount, soundOn, onDone, onSkip }) {
  const packCount = Math.max(1, Math.ceil(Math.max(0, listingCount) / 6));
  const shown = Math.min(packCount, 3);

  useEffect(() => {
    if (!soundOn) return undefined;
    const timer = window.setTimeout(playPackDrop, 900);
    return () => window.clearTimeout(timer);
  }, [soundOn]);

  useEffect(() => {
    const timer = window.setTimeout(onDone, 4200);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <section className="savvy-hunt savvy-hunt--delivery" aria-label="Savvy Scout delivering deal packs">
      <button type="button" className="savvy-hunt__skip" onClick={onSkip}>
        Skip animation
      </button>
      <div className="savvy-hunt__lights" aria-hidden>
        <span />
        <span />
        {Array.from({ length: 10 }, (_, index) => (
          <i key={index} style={{ left: `${8 + index * 9}%`, animationDelay: `${index * 0.15}s` }} />
        ))}
      </div>
      <div className="savvy-hunt__flyer">
        <img src={mascot} alt="" className="savvy-hunt__scout savvy-hunt__scout--fly" />
      </div>
      <div className="savvy-hunt__drop-zone">
        {Array.from({ length: shown }, (_, index) => (
          <div key={index} className="savvy-hunt__slot" style={{ animationDelay: `${0.85 + index * 0.18}s` }}>
            <SealedPackArt />
          </div>
        ))}
      </div>
      <p className="savvy-hunt__delivery-caption">
        {packCount} sealed {packCount === 1 ? 'pack' : 'packs'} from {listingCount} matching {listingCount === 1 ? 'listing' : 'listings'}
      </p>
    </section>
  );
}
