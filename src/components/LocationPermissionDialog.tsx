import { useState } from 'react'

type LocationPermissionDialogProps = {
  insecure: boolean
  onRetry: () => void
}

export function LocationPermissionDialog({ insecure, onRetry }: LocationPermissionDialogProps) {
  const [dismissed, setDismissed] = useState(false)
  const guidance = insecure ? getSecureContextGuidance() : getPermissionGuidance()

  if (dismissed) return null

  return (
    <div className="location-dialog-backdrop" role="presentation">
      <section
        className="location-dialog"
        role="dialog"
        aria-labelledby="location-dialog-title"
        aria-modal="true"
      >
        <button type="button" className="location-dialog-close" aria-label="Chiudi messaggio"
          onClick={() => setDismissed(true)}>×</button>
        <span className="location-dialog-icon" aria-hidden="true">⌖</span>
        <h2 id="location-dialog-title">
          {insecure ? 'La posizione richiede HTTPS' : 'L’accesso alla posizione è bloccato'}
        </h2>
        <p>
          {insecure
            ? 'Il permesso è stato concesso, ma i browser disattivano la posizione sugli indirizzi di rete non sicuri.'
            : 'MapMemory richiede l’accesso alla posizione per mostrare il tuo avatar sulla mappa.'}
        </p>
        <div className="location-dialog-guidance">
          <strong>{guidance.title}</strong>
          <ol>
            {guidance.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
        <small>
          {insecure
            ? `L'indirizzo attuale (${window.location.origin}) non può richiedere la posizione.`
            : 'Torna a MapMemory dopo aver cambiato l’impostazione, poi riprova.'}
        </small>
        <div className="location-dialog-actions">
          <button type="button" className="secondary" onClick={() => setDismissed(true)}>
            Non ora
          </button>
          {!insecure && (
            <button type="button" onClick={onRetry}>
              Riprova la posizione
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

function getSecureContextGuidance() {
  return {
    steps: [
      'Su questo computer, apri http://localhost:5173 invece dell’indirizzo 192.168.',
      'Su un altro dispositivo, usa l’indirizzo HTTPS pubblicato su Netlify.',
      'Per provare l’app sul telefono in locale, configura HTTPS attendibile per Vite o usa un tunnel HTTPS.',
    ],
    title: 'Usa un indirizzo sicuro',
  }
}

function getPermissionGuidance() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || ('standalone' in navigator && navigator.standalone === true)
  const agent = navigator.userAgent

  if (/iPad|iPhone|iPod/.test(agent)) {
    return {
      steps: standalone
        ? [
            'Apri le Impostazioni di iPhone o iPad.',
            'Vai su Privacy e sicurezza → Localizzazione.',
            'Seleziona MapMemory e scegli Mentre usi l’app; attiva Posizione precisa.',
            'Se MapMemory non compare, apri Impostazioni → App → Safari → Posizione e scegli Chiedi o Consenti.',
          ]
        : [
            'Apri questa pagina in Safari e tocca il menu della pagina accanto all’indirizzo.',
            'Apri Impostazioni sito web → Posizione e scegli Consenti.',
          ],
      title: standalone ? 'Attivala nelle Impostazioni di iOS' : 'Attivala in Safari',
    }
  }

  if (/Android/.test(agent)) {
    return {
      steps: standalone
        ? [
            'Apri Impostazioni Android → App → MapMemory.',
            'Apri Autorizzazioni → Posizione e scegli Consenti solo mentre usi l’app.',
            'Attiva la posizione precisa, se Android offre questa opzione.',
            'Se MapMemory non compare, apri Chrome → Impostazioni → Impostazioni sito → Posizione e consenti questo sito.',
          ]
        : [
            'Apri Chrome → Impostazioni → Impostazioni sito → Posizione.',
            'Trova questo sito tra quelli non consentiti e imposta Posizione su Consenti.',
          ],
      title: standalone ? 'Attivala nelle Impostazioni di Android' : 'Attivala in Chrome',
    }
  }

  return {
    steps: standalone
      ? [
          'Apri le impostazioni del computer e cerca Privacy o Localizzazione.',
          'Consenti la posizione per MapMemory o per il browser con cui è stata installata.',
          'Se necessario, apri MapMemory in una normale scheda del browser e consenti la posizione nei permessi del sito.',
        ]
      : [
          'Apri i controlli del sito accanto all’indirizzo del browser.',
          'Imposta Posizione su Consenti e ricarica MapMemory.',
        ],
    title: standalone ? 'Attivala nelle impostazioni di sistema' : 'Attivala nelle impostazioni del browser',
  }
}

declare global {
  interface Navigator {
    standalone?: boolean
  }
}
