import { adultContentPolicy } from './marketRules';
import type { PosPublishItem } from './pos';
import { CopyAction, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import { useT } from './Locale';
import { CurrencyChoices } from './Pricing';
import { isCurrency } from './currency';
import { serviceArtwork } from './serviceArtwork';
import { SellerSlots } from './Slots';
import { say } from './Feni';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Box, Camera, ChevronRight, ImagePlus, Wrench } from 'lucide-react';
import type { PhotoOffer } from './photo-market';
import { categories, conditions, districts, legacyServiceCategories, payments, serviceCategoryGroups, type Listing } from './catalog';
import { call, endpoint, errorText, localDraft, preparePhoto, type Draft } from './client';

import { listingPrice, servicePriceModes, type CatalogKind, type PriceMode, type StorefrontCategory } from './marketplace';

export function Options({ choices, empty }: { choices: readonly string[]; empty: string }) {
  const t = useT();
  return <><option value="">{t(empty)}</option>{choices.map(option => <option key={option} value={option}>{t(option)}</option>)}</>;
}

const newServiceFields = { category: 'Diensten', price_mode: 'quote' };

export function Seller({ userId, signIn, onBack, onPublished, listing, prefill, photoOffer, initialKind, posItem }: {
  userId: string | undefined; signIn: () => void; onBack: () => void; onPublished: () => void; listing?: Listing; prefill?: { title: string; category: string; district: string }; photoOffer?: PhotoOffer; initialKind?: CatalogKind; posItem?: PosPublishItem;
}) {
  const t = useT();
  const [draft, setDraft] = useState<Draft>((): Draft => listing ? { id: listing.id, step: 3, fields: {
    title: listing.title, category: listing.category, subcategory: listing.subcategory,
    price: listing.price ?? '', currency: listing.currency ?? 'SRD', price_mode: listing.price_mode ?? 'fixed', negotiable: listing.negotiable ? 'on' : '', condition: listing.condition,
    district: listing.district, payment: listing.payment, description: listing.description, seller_note: listing.seller_note ?? '',
    ...(listing.storefront_category_id && { storefront_category_id: listing.storefront_category_id }),
  } } : {
    id: crypto.randomUUID(), step: photoOffer?.photo ? 2 : initialKind === 'services' ? 3 : 1, photo: photoOffer?.photo,
    fields: photoOffer ? {
      title:photoOffer.title,category:photoOffer.category,subcategory:photoOffer.subcategory,
      district:photoOffer.district,price:photoOffer.price,targetRequest:photoOffer.targetRequest ?? '',
    } : posItem ? { title: posItem.name, price: (posItem.price_cents/100).toFixed(2), currency: posItem.currency,
      pos_item: posItem.id, pos_revision: String(posItem.revision) } : prefill ?? (initialKind === 'services' ? newServiceFields : {}),
  });
  const [chooseType, setChooseType] = useState(!listing && !photoOffer && !prefill && !initialKind);
  const [servicePreview, setServicePreview] = useState(false);
  const [saved, setSaved] = useState<Draft>();
  const [deviceDraft, setDeviceDraft] = useState<Draft>();
  const [photoUrl, setPhotoUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const extraHeading = useRef<HTMLLegendElement>(null);
  const stage = useRef<HTMLHeadingElement>(null);
  const { id, step, fields, photo } = draft;
  const currency = isCurrency(fields.currency) ? fields.currency : 'SRD';
  const currencyField = <label><EditableCopy id="field-currency" inLabel /><select className="listing-currency" value={currency} onChange={event => update('currency', event.target.value)}><CurrencyChoices /></select></label>;
  const service = fields.category === 'Diensten';
  const subs = categories[fields.category] ?? [];
  const owner = (userId ?? 'guest') + (posItem ? ':pos-publish:' + posItem.id : '');
  const [storefrontCategories, setStorefrontCategories] = useState<StorefrontCategory[]>([]);
  const [storefrontError, setStorefrontError] = useState('');
  const [storefrontRetry, setStorefrontRetry] = useState(0);
  useEffect(() => {
    if (!service || !userId) return;
    const controller = new AbortController();
    setStorefrontError('');
    call<StorefrontCategory[]>('storefront-categories', { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setStorefrontCategories(items); })
      .catch(reason => { if (!controller.signal.aborted) setStorefrontError(errorText(reason)); });
    return () => controller.abort();
  }, [service, userId, storefrontRetry]);

  useEffect(() => {
    if (listing) return;
    let active = true;
    setSaved(undefined);
    setDeviceDraft(undefined);
    Promise.all([localDraft(owner), userId && !posItem ? localDraft('guest') : undefined])
      .then(([account, device]) => {
        const matches = (stored?: Draft) => !!stored && (stored.fields.pos_item ?? '') === (posItem?.id ?? '')
          && (!initialKind || (stored.fields.category === 'Diensten') === (initialKind === 'services'));
        if (active) { setSaved(matches(account) ? account : undefined); setDeviceDraft(matches(device) ? device : undefined); }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [owner, listing, userId, initialKind, posItem?.id]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function go(next: number) {
    setDirection(next < step ? 'back' : 'forward');
    setDraft(current => ({ ...current, step: next }));
    requestAnimationFrame(() => (next === 3 ? extraHeading.current : stage.current)?.focus());
  }

  async function choose(file: File) {
    setBusy(true);
    setError('');
    try {
      const next = await preparePhoto(file);
      setDraft(current => ({ ...current, photo: next }));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function update(key: string, value: string) {
    setDraft(current => ({
      ...current,
      fields: { ...current.fields, [key]: value, ...(key === 'category' ? { subcategory: '' } : {}) },
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (service && !listing && !servicePreview) {
      setServicePreview(true); window.scrollTo(0, 0); return;
    }
    if (!service && step < 3) return go(step + 1);
    if (!navigator.onLine) {
      if (listing) setError('Je hebt internet nodig om wijzigingen op te slaan.');
      else await save('Concept bewaard op dit apparaat. Plaats je advertentie zodra je weer online bent.');
      return;
    }
    if (!userId) return signIn();
    if (!listing && !service && !photo) return go(1);
    setBusy(true);
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      if (photo) form.set('photo', photo);
      form.set('currency', currency);
      form.set('id', id);
      await call(listing ? 'edit' : 'publish', { method: 'POST', body: form });
      if (!listing) {
        await localDraft(owner, null, id).catch(() => {});
        if (userId) await localDraft('guest', null, id).catch(() => {});
      }
      onPublished();
    } catch (error) {
      say(listing ? 'Opslaan is niet gelukt. Controleer je gegevens.' : 'Plaatsen is niet gelukt. Kijk even naar de foutmelding.', 'oops');
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(message = 'Concept bewaard op dit apparaat.') {
    setError('');
    try {
      await localDraft(owner, draft);
      setSaved(draft);
      say(message);
    } catch (error) {
      setError(errorText(error));
    }
  }

  function start(kind: 'product' | 'service') {
    setChooseType(false);
    setServicePreview(false);
    const wantsService = kind === 'service';
    if (wantsService !== service) {
      const fields: Draft['fields'] = wantsService ? newServiceFields : {};
      setDraft(current => ({ id: current.id, step: wantsService ? 3 : 1, fields }));
    }
  }

  const resume = (value: Draft) => { setDraft(value); setChooseType(false); setServicePreview(false); };
  const draftButtons = <>
    {saved && (chooseType || saved.id !== id) && <button className="secondary market-more" type="button"
      onClick={() => resume(saved)}>Ga verder met je concept</button>}
    {deviceDraft && (chooseType || deviceDraft.id !== id) && deviceDraft.id !== saved?.id &&
      <button className="secondary market-more" type="button" onClick={() => resume(deviceDraft)}>Open concept van dit apparaat</button>}
  </>;
  if (chooseType) return <section className="market-seller" data-guide="sell">
    <h1><EditableCopy id="sell-choose-title" /></h1>
    <div className="market-choices">
      <CopyAction copyId="sell-product" type="button" onClick={() => start('product')}><Box aria-hidden />
        <span><strong><EditableCopy id="sell-product" insideAction /></strong><small><EditableCopy id="sell-product-caption" insideAction /></small></span><ChevronRight aria-hidden /></CopyAction>
      <CopyAction copyId="sell-service" type="button" onClick={() => start('service')}><Wrench aria-hidden />
        <span><strong><EditableCopy id="sell-service" insideAction /></strong><small><EditableCopy id="sell-service-caption" insideAction /></small></span><ChevronRight aria-hidden /></CopyAction>
    </div>
    {draftButtons}
    <button className="text-button" type="button" onClick={onBack}>{t("Terug")}</button>
  </section>;

  const publishCopy = userId ? 'sell-publish' : 'sell-sign-in';
  const serviceSubmit = listing ? 'sell-save' : !servicePreview ? 'sell-preview' : publishCopy;
  const productSubmit = listing ? 'sell-save' : step < 3 ? 'field-next' : publishCopy;

  if (service) {
    const priceMode = (fields.price_mode || 'fixed') as PriceMode;
    const existingPhoto = listing && listing.has_photo !== false ? endpoint('photo', { id }) : undefined;
    const servicePhoto = photoUrl || existingPhoto;
    const illustration = serviceArtwork(fields.subcategory ?? '');
    return <section className="market-seller" data-guide={listing ? 'edit' : servicePreview ? 'publish' : 'details'}>
      <h1><EditableCopy id={listing ? 'sell-service-edit' : servicePreview ? 'sell-service-preview' : 'sell-service-add'} /></h1>
      {!listing && !servicePreview && draftButtons}
      <form className="site-layout-sell-fields" onSubmit={submit}>
      <LayoutHandle region="sell-fields" />
        {servicePreview ? <div className="market-service-preview">
          <img src={servicePhoto || illustration} alt={servicePhoto ? "Foto van je dienst" : "Illustratie van de dienstencategorie"} />
          <h2>{fields.title}</h2><strong>{listingPrice({ price: fields.price?.replace(',', '.') || null, price_mode: priceMode, currency })}</strong>
          <p>{fields.subcategory} · {fields.district}</p><p className="listing-description">{fields.description}</p>
        </div> : <>
          <div className="market-service-upload">
            <img className="market-service-photo" src={servicePhoto || illustration} alt="" />
            <div>
              <label className="market-photo-add"><ImagePlus aria-hidden /> {servicePhoto ? 'Foto wijzigen' : 'Foto toevoegen'}
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
                  const file = event.target.files?.[0]; event.target.value = ''; if (file) void choose(file);
                }} />
              </label>
              <small>{servicePhoto ? 'Voorbeeld van je foto' : 'Optioneel. Zonder foto tonen we een illustratie van je categorie.'}</small>
            </div>
          </div>
          <label><EditableCopy id="field-title" inLabel /><input className="market-service-title" required minLength={2} maxLength={100} value={fields.title ?? ''} onChange={e => update('title', e.target.value)} /></label>
          <label><EditableCopy id="field-service-category" inLabel />
            <span className="market-service-category">
              <img src={illustration} alt="" />
              <select required value={fields.subcategory ?? ''} onChange={e => update('subcategory', e.target.value)}>
                <option value="">{t("Kies een dienstencategorie")}</option>
                {fields.subcategory && legacyServiceCategories.includes(fields.subcategory) &&
                  <option value={fields.subcategory}>{t(fields.subcategory)}</option>}
                {serviceCategoryGroups.map(group => <optgroup key={group.label} label={t(group.label)}>
                  {group.choices.map(choice => <option key={choice} value={choice}>{t(choice)}</option>)}
                </optgroup>)}
              </select>
            </span>
          </label>
          {userId && <label><EditableCopy id="sell-service-store-category" inLabel />
            <select className="storefront-category-select" value={fields.storefront_category_id ?? ''} disabled={busy || !!storefrontError}
              onChange={event => update('storefront_category_id', event.target.value)}>
              <option value="">{t("Geen categorie")}</option>
              {storefrontCategories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
            </select>
            <small className="field-hint">Bepaalt onder welke tab de dienst op je profiel verschijnt.</small>
          </label>}
          {storefrontError && <p role="alert" className="error">{storefrontError} <button type="button" className="text-button"
            onClick={() => setStorefrontRetry(value => value + 1)}>{t("Probeer opnieuw")}</button></p>}
          <label><EditableCopy id="search-district" inLabel /><select required value={fields.district ?? ''} onChange={e => update('district', e.target.value)}>
            <Options choices={districts} empty="Kies een district" /></select></label>
          <label><EditableCopy id="field-price" inLabel /><select value={priceMode} onChange={e => update('price_mode', e.target.value)}>
            {Object.entries(servicePriceModes).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </select></label>
          {priceMode !== 'quote' && <>{currencyField}<label><EditableCopy id="field-amount" inLabel /> ({currency})<input required inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?"
            value={fields.price ?? ''} onChange={e => update('price', e.target.value)} /></label></>}
          <label><EditableCopy id="field-description" inLabel /><textarea required={!listing} rows={3} maxLength={1000}
            value={fields.description ?? ''} onChange={e => update('description', e.target.value)} /></label>

        </>}
        {fields.targetRequest && <p className="slot-panel">Bij het plaatsen kan de koper je aanbod bij Passende advertenties zien.</p>}
        {(listing || servicePreview) && <small className="field-hint">{adultContentPolicy}</small>}
        {error && <p className="error" role="alert">{error}</p>}
        <CopyAction copyId={serviceSubmit} className="primary" disabled={busy}>{busy ? t('Even wachten…') : <EditableCopy id={serviceSubmit} insideAction />}</CopyAction>
        <div className="market-form-actions">
          <button type="button" className="text-button" disabled={busy} onClick={() => {
            if (servicePreview) setServicePreview(false);
            else if (listing || prefill || photoOffer || initialKind) onBack();
            else setChooseType(true);
          }}>{t("Terug")}</button>
          {!listing && <CopyAction copyId="sell-draft" type="button" className="text-button" disabled={busy} onClick={() => void save()}><EditableCopy id="sell-draft" insideAction /></CopyAction>}
        </div>
      </form>
    </section>;
  }

  return <section data-guide={listing ? 'edit' : step === 1 ? 'sell' : step === 2 ? 'details' : 'publish'}>
    <button className="text-button back" type="button" disabled={busy} onClick={() => listing || (step === 1 && (prefill || photoOffer || initialKind)) ? onBack() : step === 1 ? setChooseType(true) : go(step - 1)}><ArrowLeft aria-hidden /> {t("Terug")}</button>
    <h1><EditableCopy id={listing ? 'sell-product-edit' : 'sell-product-add'} /></h1>
    {fields.targetRequest && <p className="slot-panel">Bij het plaatsen kan de koper je aanbod met foto bij Passende advertenties zien.</p>}
    {userId && !listing && <SellerSlots key={userId} />}
    {!listing && <>
    <div className="seller-progress" aria-hidden="true" data-details={step > 1}><span /><span /></div>
    <h2 ref={stage} tabIndex={-1}><EditableCopy id={step === 1 ? 'sell-step-photo' : 'sell-step-details'} /></h2>
    {draftButtons}
    {step === 1 && <p>Gebruik een duidelijke foto van je artikel of een voorbeeld van je werk.</p>}
    </>}
    <form className="site-layout-sell-fields" onSubmit={submit}>
      <LayoutHandle region="sell-fields" />
      <div key={step === 1 ? 'photo' : 'details'} className={step === 1 ? 'photo-picker step-enter' : 'photo-picker compact step-enter'} data-direction={direction}>
        {(photo && photoUrl) || listing ? <img src={(photo && photoUrl) || endpoint('photo', { id })} alt="Foto van je artikel" /> :
          <div className="photo-empty"><ImagePlus size={54} aria-hidden /><span>{t("Voeg een foto toe")}</span></div>}
        <div className="photo-actions">
          <label className="upload">
            <ImagePlus aria-hidden />{photo || listing ? 'Foto wijzigen' : Capacitor.isNativePlatform() ? 'Kies een foto' : 'Maak of kies een foto'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }} />
          </label>
          {Capacitor.isNativePlatform() && <label className="upload">
            <Camera aria-hidden />Maak een foto
            <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }} />
          </label>}
        </div>
      </div>
      {step >= 2 && <div className="seller-fields step-enter" data-direction={direction}>
        <label><EditableCopy id={service ? 'sell-service-name' : 'field-name'} inLabel /><input required minLength={2} maxLength={100} value={fields.title ?? ''} onChange={event => update('title', event.target.value)} /></label>
        <label><EditableCopy id="search-category" inLabel /><select required value={fields.category ?? ''} onChange={event => update('category', event.target.value)}>
          <Options choices={Object.keys(categories).filter(category => category !== 'Diensten')} empty="Kies een categorie" />
        </select></label>
        {subs.length > 0 && <label><EditableCopy id="field-subcategory" inLabel /><select required value={fields.subcategory ?? ''} onChange={event => update('subcategory', event.target.value)}>
          <Options choices={subs} empty="Kies een subcategorie" />
        </select></label>}
        {currencyField}
        <label><EditableCopy id="field-price" inLabel /> <span className="price-input"><span>{currency}</span><input required inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" value={fields.price ?? ''} onChange={event => update('price', event.target.value)} /></span></label>
        <label className="checkbox"><input type="checkbox" checked={fields.negotiable === 'on'} onChange={event => update('negotiable', event.target.checked ? 'on' : '')} /> <EditableCopy id="sell-negotiable" inLabel /></label>
      </div>}
      {step === 3 && <fieldset className="seller-extra step-enter">
        <legend tabIndex={-1} ref={extraHeading}>{service ? 'District en betaling' : 'Conditie, district en betaling'}</legend>
        {([{ key: 'condition', label: 'Conditie', choices: conditions }, { key: 'district', label: 'District', choices: districts }, { key: 'payment', label: 'Betaalmethode', choices: payments }]).filter(field => !service || field.key !== 'condition').map(field =>
          <label key={field.key}>{field.label}<select required value={fields[field.key] ?? ''} onChange={event => update(field.key, event.target.value)}>
            <Options choices={field.choices} empty={'Kies ' + field.label.toLowerCase()} />
          </select></label>
        )}
      </fieldset>}
      {(listing || (service && step === 3)) && <label><EditableCopy id={service ? 'sell-service-extra' : 'sell-extra'} inLabel />
        <textarea rows={4} maxLength={1000} value={fields.description ?? ''}
          placeholder={service ? 'Beschrijf wat je doet, wat bij de prijs hoort en waar je werkt' : 'Bijvoorbeeld merk, maat, accessoires of beschadigingen'} onChange={event => update('description', event.target.value)} />
      </label>}
      {step === 3 && <label><EditableCopy id="sell-note" inLabel />
        <textarea rows={3} maxLength={1000} value={fields.seller_note ?? ''}
          placeholder="Bijvoorbeeld schade, wat erbij zit of wanneer je bereikbaar bent"
          onChange={event => update('seller_note', event.target.value)} />
        <small className="field-hint"><EditableCopy id="sell-note-caption" inLabel /></small>
      </label>}
      {(listing || step === 3) && <small className="field-hint">{adultContentPolicy}</small>}
      {error && <p className="error" role="alert">{error}</p>}
      <CopyAction copyId={productSubmit} className="primary" disabled={busy || (!listing && !photo)}>{busy ? t('Even wachten…') : <EditableCopy id={productSubmit} insideAction />}</CopyAction>
      {!listing && <CopyAction copyId="sell-draft" className="text-button centered" type="button" disabled={busy} onClick={() => void save()}><EditableCopy id="sell-draft" insideAction /></CopyAction>}
    </form>
  </section>;
}
