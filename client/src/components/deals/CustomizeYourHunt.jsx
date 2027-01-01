import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  HUNT_CATEGORIES,
  HUNT_CONDITIONS,
  buildHuntSearch,
  optionsForField,
  suggestionsForField,
} from '../../lib/huntCatalog';
import ebayService from '../../services/ebayService';
import DealSearchModeSelector from './DealSearchModeSelector';
import '../../styles/CustomizeYourHunt.css';

function emptySelections() {
  return { minPrice: '', maxPrice: '', conditionIds: '' };
}

export default function CustomizeYourHunt({
  mode,
  onModeChange,
  selections,
  onSelectionsChange,
  openCategoryId,
  onOpenCategory,
  onHunt,
}) {
  const category = HUNT_CATEGORIES.find((row) => row.id === openCategoryId) || null;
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
        const aspects = Array.isArray(payload?.aspects) ? payload.aspects : [];
        for (const field of category.fields) {
          if (!field.aspectName) continue;
          const match = aspects.find(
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

  const setField = (id, value) => {
    const next = { ...selections, [id]: value };
    const clearDependents = (parentId) => {
      for (const field of category?.fields || []) {
        if (field.dependsOn === parentId) {
          next[field.id] = '';
          clearDependents(field.id);
        }
      }
    };
    clearDependents(id);
    onSelectionsChange(next);
  };

  const launch = (browseAll) => {
    if (!category) return;
    const built = buildHuntSearch(category, selections, { browseAll, liveAspectValues: liveAspects });
    onHunt(built, category);
  };

  return (
    <section className="qscc-glass rounded-2xl p-5 sm:p-6 cyh">
      <h3 className="text-2xl font-black text-white mb-1">Customize Your Hunt</h3>
      <p className="text-sm text-slate-300 mb-4">
        Pick a live preview, then narrow it only where you want. Every filter is optional.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
        {HUNT_CATEGORIES.map((cat) => (
          <motion.button
            key={cat.id}
            type="button"
            aria-pressed={openCategoryId === cat.id}
            aria-label={`${cat.title}. ${cat.preview}. Customize this hunt.`}
            className={`qscc-category qscc-category-launchpad rounded-2xl p-4 text-left ${openCategoryId === cat.id ? 'cyh__tile--open' : ''}`}
            whileTap={{ scale: 0.985 }}
            onClick={() => onOpenCategory(openCategoryId === cat.id ? '' : cat.id)}
          >
            <div className="qscc-category-title font-extrabold leading-snug">{cat.title}</div>
            <div className="qscc-category-preview text-xs mt-2 leading-relaxed">{cat.preview}</div>
            <div className="qscc-category-launch-hint">Customize hunt</div>
          </motion.button>
        ))}
      </div>

      {category ? (
        <div className="cyh__panel" role="region" aria-label={`Filters for ${category.title}`}>
          <div className="cyh__panel-head">
            <h4>{category.title.replace('Live Preview ', '')}</h4>
            <p>
              Type any brand or model. Suggestions are optional, and a custom name is always accepted. An eBay aspect filter is sent only when the text exactly matches a marketplace value.
            </p>
          </div>
          <div className="cyh__grid">
            {category.fields.map((field) => {
              if (field.type === 'suggest') {
                const suggestions = suggestionsForField(field, selections, liveAspects[field.id]);
                const listId = `cyh-${category.id}-${field.id}`;
                return (
                  <label key={field.id} className="cyh__field">
                    <span>
                      {field.label}
                      {field.aspectName && liveAspects[field.id]?.length ? ' · suggestions include eBay' : ''}
                    </span>
                    <input
                      type="text"
                      list={listId}
                      value={selections[field.id] || ''}
                      placeholder={field.role === 'brand' ? 'Any brand' : field.role === 'model' ? 'Any model' : 'Optional'}
                      maxLength={60}
                      onChange={(event) => setField(field.id, event.target.value)}
                    />
                    <datalist id={listId}>
                      {suggestions.map((option) => (
                        <option key={option} value={option} />
                      ))}
                    </datalist>
                  </label>
                );
              }
              const options = field.aspectName && liveAspects[field.id]?.length
                ? liveAspects[field.id]
                : optionsForField(field, selections);
              if (field.type === 'text') {
                return (
                  <label key={field.id} className="cyh__field">
                    <span>{field.label}</span>
                    <input
                      type="text"
                      value={selections[field.id] || ''}
                      placeholder={field.placeholder || ''}
                      maxLength={60}
                      onChange={(event) => setField(field.id, event.target.value)}
                    />
                  </label>
                );
              }
              const waitingOnParent = field.dependsOn && !selections[field.dependsOn];
              return (
                <label key={field.id} className="cyh__field">
                  <span>
                    {field.label}
                    {field.aspectName && liveAspects[field.id]?.length ? ' · eBay aspect' : ''}
                  </span>
                  <select
                    value={selections[field.id] || ''}
                    disabled={waitingOnParent || options.length === 0}
                    onChange={(event) => setField(field.id, event.target.value)}
                  >
                    <option value="">{waitingOnParent ? `Select ${field.dependsOn} first` : 'Any'}</option>
                    {options.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              );
            })}
            <label className="cyh__field">
              <span>Minimum budget</span>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="Optional"
                value={selections.minPrice || ''}
                onChange={(event) => setField('minPrice', event.target.value)}
              />
            </label>
            <label className="cyh__field">
              <span>Maximum budget</span>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="Optional"
                value={selections.maxPrice || ''}
                onChange={(event) => setField('maxPrice', event.target.value)}
              />
            </label>
            <label className="cyh__field">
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
          <DealSearchModeSelector mode={mode} onChange={onModeChange} variant="advanced" />
          <div className="cyh__actions">
            <button type="button" className="cyh__browse" onClick={() => launch(true)}>
              Browse All
            </button>
            <button type="button" className="cyh__hunt" onClick={() => launch(false)}>
              Hunt My Deals
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export { emptySelections };
