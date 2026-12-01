# Sons de la carte

Les sons joués par `dist/sons.js` sont des enregistrements générés pour la carte avec ElevenLabs Sound Effects (modèle `elevenlabs-sound-effects-v2`), appelé par l’API Venice. Ce dossier garde de quoi les refaire.

- `prompts.json` : la description donnée au modèle pour chaque son, sa durée et s’il a été demandé en boucle.
- `brut/` : les prises retenues, telles que le modèle les a rendues (MP3 stéréo, 128 kbit/s).
- `generer.py` : tire les prises manquantes. Chaque tirage est différent : supprimer une prise de `brut/` en demande une nouvelle.
- `preparer.py` : fabrique les fichiers de `dist/sons/` à partir de `brut/`. Il passe en mono, coupe les silences, met tous les sons au même niveau et rend les boucles continues.

```sh
VENICE_API_KEY=… python3 generer.py      # seulement s’il manque des prises
python3 preparer.py                      # demande ffmpeg, numpy et scipy
```

## Boucles

Une ambiance tourne en boucle sans raccord audible : la fin de la boucle est fondue dans ce qui précédait son début. Pour les prises rythmées (stade, cortège, tambours), la longueur est choisie pour que le rythme tombe juste au raccord. `preparer.py` affiche la longueur de chaque boucle ; si l’une change, il faut la reporter dans la table `beds` de `dist/sons.js`.

Le MP3 ajoute un court silence au début et à la fin d’un fichier. Chaque fichier d’ambiance répète donc un quart de seconde de sa boucle avant et après elle, et le lecteur boucle entre ces deux marges.

## Prises

| Son | Durée | Description donnée au modèle |
| --- | --- | --- |
| `vent` | 22 s, boucle | Gentle steady wind high above a city, soft airy breeze, calm and open, no voices, no music |
| `ville` | 22 s, boucle | Even, continuous city room tone outdoors in a small European town at midday: a gentle wash of distant traffic and faint far-away voices blending together, nothing in the foreground, no single event stands out. No music. |
| `eau` | 22 s, boucle | Calm river water lapping gently against a stone quay, soft small ripples and little splashes, close and peaceful. No voices, no music. |
| `oiseaux` | 22 s, boucle | Songbirds singing in a quiet city park on a spring morning: blackbird, robin, sparrows and tits, lively and natural, with a light breeze in the leaves. No traffic, no voices, no music. |
| `nuit` | 22 s, boucle | Quiet summer night in a small town: crickets chirping steadily, very faint distant hum, peaceful. No voices, no music. |
| `marche` | 22 s, boucle | Soft indistinct murmur of a large crowd strolling through an outdoor market, many people talking at once in a low hum, completely unintelligible, no distinct words, no shouting, with footsteps on paving stones and rustling paper bags. No music. |
| `stade` | 22 s, boucle | Inside a packed football stadium during a match: tens of thousands of supporters singing and chanting together, rhythmic clapping, drums in the stands, constant roar. No commentator, no music. |
| `cortege` | 22 s, boucle | Protest march in a French city street: a large crowd chanting a slogan together in call and response, a leader shouting through a megaphone, snare drums and a bass drum beating a marching rhythm, whistles. |
| `tambours` | 22 s, boucle | A batucada drum band marching in the street during a demonstration, driving samba rhythm on surdo bass drums, snares and a whistle, heard from the pavement. No singing, no music other than drums. |
| `metro` | 22 s, boucle | Inside an underground metro station: low steady rumble and ventilation hum, echoing tunnel air, a train moving far away in the tunnel. No announcements, no voices, no music. |
| `avion` | 12 s, boucle | Steady engine drone of a small single-engine propeller aeroplane flying overhead, heard from the ground, constant pitch. No voices, no music. |
| `cloche-cathedrale` | 14 s | A large bronze cathedral bell tolling slowly three times, deep and solemn, each strike ringing out with a long resonant decay, heard from the square below. |
| `cloche-mairie` | 10 s | A town hall clock bell striking three times, medium-pitched bright bell, evenly spaced strikes with natural decay, in an open city square. |
| `voiture-1` | 6 s | A car driving past in the distance on a town street, heard from across a square, soft and muffled, slowly approaching then fading away. |
| `voiture-2` | 6 s | A small city car rolling by slowly on a narrow street some distance away, quiet engine hum, gentle, fading in and out. |
| `sifflet` | 2 s | A football referee's whistle: one long sharp blast, outdoors in a stadium. |
| `but` | 9 s | A football stadium crowd erupting in a huge joyful roar after a goal, cheering and applause, then slowly settling. |
| `carillon` | 3 s | Three soft bell-like electronic notes descending in pitch, one after another, a pleasant train door chime. |

Le marché est volontairement un brouhaha sans mots : les essais avec des vendeurs qui parlent donnaient d’autres langues que le français.
