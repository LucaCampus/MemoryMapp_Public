# MemoryMapp

MemoryMapp is an interactive map for photo and video memories, with zoom-based clustering and local storage. Built with React, TypeScript, MapLibre GL, and IndexedDB.

MemoryMapp organizza foto e video in una mappa interattiva dei ricordi. Questa edizione
portfolio riprende schermate, componenti, stili e animazioni dell’app originale.
I due profili sono fittizi. La mappa parte con quattro ricordi inventati e immagini
generate per la demo.

## Avvio

Richiede Node.js 22.12+ e npm 10+.

```sh
npm ci
npm run dev
```

Scegli un profilo, esplora le pile di ricordi, oppure usa **Aggiungi** per importare
una foto e posizionarla sulla mappa. I file e le modifiche sono salvati in
IndexedDB, nel browser che stai usando.

## Come funziona

- React e TypeScript gestiscono l’interfaccia originale. MapLibre GL visualizza
  la cartografia pubblica CARTO Positron basata su OpenStreetMap.
- Il raggruppamento cambia con lo zoom. Una griglia spaziale riduce i confronti
  tra punti e una struttura union-find riunisce i ricordi vicini.
- L’importazione può leggere le coordinate dai metadati fotografici. Puoi anche
  assegnare una posizione manualmente. La ricerca di luoghi interroga Nominatim.
- La build è statica. Cloud, posizione condivisa, eventi, appuntamenti e
  notifiche sono disattivati nella demo.

## Build e pubblicazione

```sh
npm test
npm run build
npm run preview
```

Pubblica **dist/** su un hosting statico. Per la repo portfolio usa una cronologia
Git nuova a partire da questa cartella. Foto, profili e luoghi della demo sono
inclusi nel codice e negli asset pubblici.
