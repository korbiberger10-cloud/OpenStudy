((root) => {
  'use strict';

  const OpenStudy = (root.OpenStudy = root.OpenStudy || {});

  const QUOTES = [
    { text: 'Der beste Zeitpunkt, anzufangen, ist genau jetzt.', author: 'Dein Lernraum · Dein Tempo' },
    { text: 'Kleine, regelmäßige Schritte schlagen jede Nachtschicht vor der Prüfung.', author: 'Spaced Repetition' },
    { text: 'Wer eine Antwort aktiv abruft, lernt doppelt so nachhaltig wie beim bloßen Lesen.', author: 'Active Recall' },
    { text: 'Es geht nicht um Perfektion, sondern darum, morgen wieder aufzutauchen.', author: 'Lerngewohnheit' },
    { text: 'Wenn du etwas einfach erklären kannst, hast du es wirklich verstanden.', author: 'Feynman-Prinzip' },
    { text: 'Pausen sind kein Zeitverlust – im Schlaf und in Ruhe festigt dein Gehirn Wissen.', author: 'Lernpsychologie' }
  ];

  const SAMPLE_MATERIALS = [
    {
      id: 'photosynthese',
      title: 'Photosynthese Grundlagen',
      subject: 'Biologie',
      text: `# Photosynthese
Die Photosynthese ist der biochemische Prozess, bei dem Pflanzen, Algen und bestimmte Bakterien mithilfe von Lichtenergie aus Kohlenstoffdioxid und Wasser Glucose und Sauerstoff herstellen.

## Ort der Reaktion
Chloroplasten: Zellorganellen in grünen Pflanzenteilen, in denen die Photosynthese stattfindet.
Chlorophyll: Der grüne Blattfarbstoff, der vor allem blaues und rotes Licht absorbiert.
Stomata: Winzige Spaltöffnungen an der Blattunterseite, über die Kohlenstoffdioxid aufgenommen und Sauerstoff abgegeben wird.

## Zwei Teilprozesse
Lichtreaktion: Findet in den Thylakoidmembranen statt und wandelt Lichtenergie in chemische Energie (ATP und NADPH) um, wobei Sauerstoff aus Wasser entsteht.
Calvin-Zyklus: Die lichtunabhängige Reaktion im Stroma der Chloroplasten, in der Kohlenstoffdioxid mithilfe von ATP und NADPH zu Glucose aufgebaut wird.

F: Wie lautet die vereinfachte Wortgleichung der Photosynthese?
A: Kohlenstoffdioxid + Wasser + Lichtenergie → Glucose + Sauerstoff.`
    },
    {
      id: 'lineare-funktionen',
      title: 'Lineare Funktionen',
      subject: 'Mathematik',
      text: `Lineare Funktion: Eine Funktion der Form f(x) = m·x + b, deren Graph eine Gerade im Koordinatensystem ist.
Steigung m: Gibt an, wie stark und in welche Richtung die Gerade steigt oder fällt.
y-Achsenabschnitt b: Der Wert, an dem die Gerade die y-Achse schneidet (Punkt (0|b)).
Nullstelle: Der x-Wert, an dem die Gerade die x-Achse schneidet; man berechnet ihn über f(x) = 0.
Steigungsdreieck: Grafisches Hilfsmittel, um m = Δy / Δx aus zwei Punkten auf der Geraden abzulesen.
Parallele Geraden: Zwei Geraden sind parallel, wenn sie dieselbe Steigung m, aber unterschiedliche y-Achsenabschnitte besitzen.
Orthogonale Geraden: Zwei Geraden stehen senkrecht aufeinander, wenn das Produkt ihrer Steigungen −1 ergibt (m1 · m2 = −1).`
    },
    {
      id: 'vokabeln-csv',
      title: 'English · Academic Phrases',
      subject: 'Englisch',
      csv: `Begriff;Antwort;Hinweis
however;jedoch, allerdings;Gegensatz einleiten
furthermore;außerdem, darüber hinaus;Argument ergänzen
to emphasize;betonen, hervorheben;Verb
evidence;Beweis, Beleg;Unzählbares Nomen
consequently;folglich, infolgedessen;Folge ausdrücken
approach;Ansatz, Vorgehensweise;Nomen`
    }
  ];

  function createDefaultState(todayKey) {
    const engine = OpenStudy.engine || (typeof require === 'function' ? require('./engine.js') : null);
    const key = todayKey || engine.localDateKey();
    const dMinus1 = engine.addDays(key, -1);
    const dMinus2 = engine.addDays(key, -2);
    const dMinus4 = engine.addDays(key, -4);
    const dPlus2 = engine.addDays(key, 2);
    const dPlus5 = engine.addDays(key, 5);
    const dPlus9 = engine.addDays(key, 9);
    const dPlus12 = engine.addDays(key, 12);

    const card = (data) => engine.createCard(data);

    const sets = [
      {
        id: 'biology',
        title: 'Zellbiologie',
        subject: 'Biologie',
        summary:
          'Die Zelle ist die kleinste lebende Einheit aller Organismen. Wichtige Zellorganellen wie Zellkern, Mitochondrien, Ribosomen und – bei Pflanzen – Chloroplasten übernehmen spezialisierte Aufgaben für Energiegewinnung, Stoffaustausch und Vererbung.',
        keywords: ['Zelle', 'Mitochondrien', 'Zellmembran', 'Ribosomen', 'Zellkern', 'Chloroplasten', 'ATP'],
        sourceText: '',
        favorite: true,
        minutes: 18,
        createdAt: `${dMinus4}T10:00:00`,
        lastStudiedAt: `${dMinus1}T16:30:00`,
        cards: [
          card({
            id: 'bio-1',
            q: 'Was ist die kleinste lebende Einheit eines Organismus?',
            a: 'Die Zelle ist die kleinste lebende Einheit und bildet die grundlegende Baueinheit aller Lebewesen.',
            hint: 'Daraus setzen sich Gewebe und Organe zusammen.',
            options: ['Die Zelle', 'Das Organ', 'Das Gewebe', 'Der Zellkern'],
            correctAnswer: 'Die Zelle',
            box: 4, reps: 4, interval: 14, dueAt: dPlus9
          }),
          card({
            id: 'bio-2',
            q: 'Welche Aufgabe hat die Zellmembran?',
            a: 'Sie grenzt die Zelle nach außen ab und kontrolliert, welche Stoffe hinein- und hinausgelangen.',
            hint: 'Sie wirkt wie ein selektiver Türsteher.',
            options: ['Sie produziert Energie', 'Sie kontrolliert den Stoffaustausch', 'Sie speichert die Erbinformation', 'Sie baut Proteine ab'],
            correctAnswer: 'Sie kontrolliert den Stoffaustausch',
            box: 4, reps: 3, interval: 10, dueAt: dPlus5
          }),
          card({
            id: 'bio-3',
            q: 'Wo findet die Zellatmung hauptsächlich statt?',
            a: 'In den Mitochondrien. Dort wird aus Nährstoffen Energie in Form von ATP gewonnen.',
            hint: 'Sie werden oft als „Kraftwerke der Zelle“ bezeichnet.',
            options: ['Im Zellkern', 'In den Mitochondrien', 'Im Golgi-Apparat', 'An den Ribosomen'],
            correctAnswer: 'In den Mitochondrien',
            box: 2, reps: 2, interval: 3, dueAt: key
          }),
          card({
            id: 'bio-4',
            q: 'Welche Funktion haben Ribosomen?',
            a: 'Ribosomen sind die Orte der Proteinbiosynthese: Sie setzen Aminosäuren zu Proteinen zusammen.',
            hint: 'Sie bauen Eiweiße nach Bauplan der mRNA.',
            options: ['Sie speichern Wasser', 'Sie stellen Proteine her', 'Sie verdauen Abfallstoffe', 'Sie steuern die Zellteilung'],
            correctAnswer: 'Sie stellen Proteine her',
            box: 2, reps: 2, interval: 2, dueAt: key, starred: true
          }),
          card({
            id: 'bio-5',
            q: 'Was enthält der Zellkern?',
            a: 'Der Zellkern enthält den größten Teil der Erbinformation (DNA) und steuert wichtige Zellvorgänge.',
            hint: 'Die Steuerzentrale eukaryotischer Zellen.',
            options: ['Zellsaft', 'Chlorophyll', 'DNA und Erbinformation', 'Verdauungsenzyme'],
            correctAnswer: 'DNA und Erbinformation',
            box: 1, reps: 1, interval: 1, dueAt: key
          }),
          card({
            id: 'bio-6',
            q: 'Was ist die Aufgabe der Chloroplasten?',
            a: 'Chloroplasten ermöglichen Pflanzenzellen die Fotosynthese. Sie enthalten dafür den grünen Farbstoff Chlorophyll.',
            hint: 'Nur in grünen Pflanzenzellen und Algen vorhanden.',
            options: ['Fotosynthese', 'Zellatmung', 'Proteinherstellung', 'Stofftransport'],
            correctAnswer: 'Fotosynthese',
            box: 1, reps: 1, interval: 1, dueAt: dPlus2
          }),
          card({
            id: 'bio-7',
            q: 'Was unterscheidet Pflanzenzellen zusätzlich von Tierzellen?',
            a: 'Pflanzenzellen besitzen eine Zellwand, Chloroplasten und eine große Zentralvakuole.',
            hint: 'Es sind drei typische Merkmale (u. a. Stabilität und Fotosynthese).',
            options: ['Einen Zellkern', 'Eine Zellmembran', 'Zellwand, Chloroplasten und Zentralvakuole', 'Mitochondrien'],
            correctAnswer: 'Zellwand, Chloroplasten und Zentralvakuole',
            box: 0, reps: 0, interval: 0, dueAt: null
          }),
          card({
            id: 'bio-8',
            q: 'Was bedeutet semipermeabel?',
            a: 'Semipermeabel bedeutet halbdurchlässig: Eine Membran lässt bestimmte Stoffe passieren, andere aber nicht.',
            hint: 'Lateinisch „semi“ = halb.',
            options: ['Vollständig undurchlässig', 'Halbdurchlässig', 'Nur für Wasser durchlässig', 'Gleichmäßig durchlässig'],
            correctAnswer: 'Halbdurchlässig',
            box: 0, reps: 0, interval: 0, dueAt: null, starred: true
          })
        ]
      },
      {
        id: 'history',
        title: 'Die Weimarer Republik',
        subject: 'Geschichte',
        summary:
          'Die Weimarer Republik (1918/19–1933) war die erste parlamentarische Demokratie in Deutschland. Sie startete unter den Folgen des Versailler Vertrags und der Hyperinflation 1923, stabilisierte sich ab 1924 und endete 1933 mit der Machtübertragung an Hitler.',
        keywords: ['Weimarer Verfassung', 'Versailler Vertrag', 'Hyperinflation', 'Rentenmark', 'Reichstag', '1933'],
        sourceText: '',
        favorite: false,
        minutes: 24,
        createdAt: `${dMinus4}T14:00:00`,
        lastStudiedAt: `${dMinus1}T18:10:00`,
        cards: [
          card({
            id: 'hist-1',
            q: 'Wann wurde die Weimarer Republik gegründet?',
            a: 'Die Weimarer Republik entstand 1918/19 nach dem Ende des Ersten Weltkriegs. Die Verfassung trat am 11. August 1919 in Kraft.',
            hint: 'Direkt nach der Novemberrevolution.',
            options: ['1914', '1918/19', '1933', '1945'],
            correctAnswer: '1918/19',
            box: 4, reps: 4, interval: 14, dueAt: dPlus9
          }),
          card({
            id: 'hist-2',
            q: 'Was regelte der Versailler Vertrag?',
            a: 'Der Vertrag von Versailles von 1919 beendete formal den Ersten Weltkrieg mit Deutschland. Er beinhaltete Gebietsabtretungen, Abrüstung und Reparationszahlungen.',
            hint: 'Friedensvertrag von 1919 mit hohen Auflagen.',
            options: [
              'Die deutsche Wiedervereinigung',
              'Gebietsabtretungen, Abrüstung und Reparationszahlungen',
              'Die Gründung der NATO',
              'Die Einführung des Euro'
            ],
            correctAnswer: 'Gebietsabtretungen, Abrüstung und Reparationszahlungen',
            box: 4, reps: 3, interval: 10, dueAt: dPlus5
          }),
          card({
            id: 'hist-3',
            q: 'Was war die Inflation von 1923?',
            a: 'Eine Hyperinflation, bei der die Preise extrem stiegen und die Mark rapide an Wert verlor.',
            hint: 'Geldscheine erreichten Billionenbeträge.',
            options: [
              'Ein starker Wirtschaftsboom',
              'Eine Hyperinflation mit rasendem Wertverlust der Mark',
              'Eine Steuerreform',
              'Die Einführung einer neuen Verfassung'
            ],
            correctAnswer: 'Eine Hyperinflation mit rasendem Wertverlust der Mark',
            box: 4, reps: 3, interval: 8, dueAt: dPlus5
          }),
          card({
            id: 'hist-4',
            q: 'Wie hieß die Währung ab 1923/24 zur Stabilisierung?',
            a: 'Die Rentenmark stabilisierte die Währung ab November 1923; 1924 wurde die Reichsmark eingeführt.',
            hint: 'Beide Namen enden auf „-mark“.',
            options: ['Euro', 'Rentenmark und später Reichsmark', 'D-Mark', 'Goldmark'],
            correctAnswer: 'Rentenmark und später Reichsmark',
            box: 2, reps: 2, interval: 3, dueAt: key
          }),
          card({
            id: 'hist-5',
            q: 'Wann endete die Weimarer Republik?',
            a: '1933, als Adolf Hitler zum Reichskanzler ernannt wurde und die Demokratie in eine Diktatur umgewandelt wurde.',
            hint: '30. Januar dieses Jahres.',
            options: ['1919', '1929', '1933', '1949'],
            correctAnswer: '1933',
            box: 3, reps: 3, interval: 5, dueAt: dPlus2
          }),
          card({
            id: 'hist-6',
            q: 'Was war der Reichstag?',
            a: 'Das vom Volk gewählte Parlament der Weimarer Republik, das Gesetze beschloss.',
            hint: 'Die Legislative auf Reichsebene.',
            options: ['Das Verfassungsgericht', 'Das gewählte Parlament', 'Der Amtssitz des Kaisers', 'Die Reichsregierung'],
            correctAnswer: 'Das gewählte Parlament',
            box: 1, reps: 1, interval: 1, dueAt: key
          })
        ]
      },
      {
        id: 'english',
        title: 'English · Travel vocabulary',
        subject: 'Englisch',
        summary:
          'Nützliche Vokabeln und höfliche Wendungen rund ums Reisen mit Zug, Flugzeug und Hotel – ideal für aktives Üben im Karteikarten- und Schreibmodus.',
        keywords: ['platform', 'luggage', 'departure', 'arrival', 'itinerary', 'to book'],
        sourceText: '',
        favorite: false,
        minutes: 10,
        createdAt: `${dMinus4}T16:00:00`,
        lastStudiedAt: `${dMinus2}T11:20:00`,
        cards: [
          card({
            id: 'eng-1',
            q: 'Wie sagt man „Bahnsteig“ auf Englisch?',
            a: 'Platform. Beispiel: The train leaves from platform four.',
            hint: 'Beginnt mit „P“.',
            options: ['Station', 'Platform', 'Railway', 'Ticket office'],
            correctAnswer: 'Platform',
            box: 3, reps: 2, interval: 4, dueAt: dPlus2
          }),
          card({
            id: 'eng-2',
            q: 'Was bedeutet „to book a room“?',
            a: 'Ein Zimmer buchen oder reservieren.',
            hint: 'Typisch im Hotel.',
            options: ['Ein Zimmer reinigen', 'Ein Zimmer buchen', 'Ein Zimmer verlassen', 'Ein Zimmer teilen'],
            correctAnswer: 'Ein Zimmer buchen',
            box: 2, reps: 1, interval: 1, dueAt: key
          }),
          card({
            id: 'eng-3',
            q: 'Wie fragt man höflich nach dem Weg?',
            a: '„Could you tell me how to get to …?“ bedeutet: Können Sie mir sagen, wie ich zu … komme?',
            hint: 'Nutzt die höfliche Form „Could you …“.',
            options: [
              'Where you are?',
              'Could you tell me how to get to …?',
              'How much does it cost?',
              'I would like a room.'
            ],
            correctAnswer: 'Could you tell me how to get to …?',
            box: 0, reps: 0, interval: 0, dueAt: null
          }),
          card({
            id: 'eng-4',
            q: 'Was ist „luggage“?',
            a: 'Luggage bedeutet Gepäck. Das Wort ist im Englischen normalerweise unzählbar.',
            hint: 'Koffer und Taschen auf Reisen.',
            options: ['Fahrkarte', 'Gepäck', 'Reisepass', 'Reiseplan'],
            correctAnswer: 'Gepäck',
            box: 1, reps: 1, interval: 1, dueAt: key
          }),
          card({
            id: 'eng-5',
            q: 'Was bedeutet „departure“?',
            a: 'Departure heißt Abfahrt oder Abflug. Das Gegenteil ist arrival (Ankunft).',
            hint: 'Sieht man auf Anzeigetafeln am Flughafen.',
            options: ['Ankunft', 'Abfahrt oder Abflug', 'Verspätung', 'Zwischenstopp'],
            correctAnswer: 'Abfahrt oder Abflug',
            box: 0, reps: 0, interval: 0, dueAt: null
          }),
          card({
            id: 'eng-6',
            q: 'Was bedeutet „itinerary“?',
            a: 'Ein detaillierter Reiseplan bzw. die Reiseroute mit Stationen und Zeiten.',
            hint: 'Hilft beim Überblick über alle Etappen.',
            options: ['Reiseversicherung', 'Reiseplan / Reiseroute', 'Handgepäck', 'Schalter'],
            correctAnswer: 'Reiseplan / Reiseroute',
            box: 0, reps: 0, interval: 0, dueAt: null, starred: true
          })
        ]
      }
    ];

    return {
      version: engine.STORE_VERSION,
      profile: {
        name: 'Lernender',
        dailyGoalMinutes: 20,
        theme: 'light',
        avatarColor: 'peach'
      },
      subjects: [
        { name: 'Biologie', color: 'mint', icon: 'leaf' },
        { name: 'Geschichte', color: 'peach', icon: 'landmark' },
        { name: 'Englisch', color: 'lilac', icon: 'globe' }
      ],
      sets,
      recent: ['biology', 'history', 'english'],
      activityLog: {
        [dMinus4]: { minutes: 14, cards: 9, correct: 7 },
        [dMinus2]: { minutes: 18, cards: 11, correct: 9 },
        [dMinus1]: { minutes: 22, cards: 14, correct: 12 }
      },
      sessions: [
        {
          id: 'sess-demo-1',
          setId: 'history',
          setTitle: 'Die Weimarer Republik',
          subject: 'Geschichte',
          mode: 'quiz',
          minutes: 10,
          reviewed: 6,
          correct: 5,
          at: `${dMinus1}T18:10:00`
        },
        {
          id: 'sess-demo-2',
          setId: 'biology',
          setTitle: 'Zellbiologie',
          subject: 'Biologie',
          mode: 'cards',
          minutes: 12,
          reviewed: 8,
          correct: 7,
          at: `${dMinus1}T16:30:00`
        },
        {
          id: 'sess-demo-3',
          setId: 'english',
          setTitle: 'English · Travel vocabulary',
          subject: 'Englisch',
          mode: 'cards',
          minutes: 10,
          reviewed: 6,
          correct: 5,
          at: `${dMinus2}T11:20:00`
        }
      ],
      tasks: [
        { id: 'task-1', title: 'Fällige Zellbiologie-Karten wiederholen', setId: 'biology', subject: 'Biologie', minutes: 10, mode: 'cards', done: false, date: key },
        { id: 'task-2', title: 'Travel vocabulary aktiv tippen', setId: 'english', subject: 'Englisch', minutes: 10, mode: 'write', done: false, date: key },
        { id: 'task-3', title: 'Kurzes Quiz: Weimarer Republik', setId: 'history', subject: 'Geschichte', minutes: 8, mode: 'quiz', done: false, date: key }
      ],
      exams: [
        { id: 'exam-1', title: 'Biologie-Klausur: Zellaufbau', subject: 'Biologie', setId: 'biology', date: dPlus12 }
      ],
      totals: {
        minutes: 54,
        cards: 34,
        correct: 28
      },
      dismissedAlerts: [],
      quoteIndex: 0,
      viewMode: 'grid'
    };
  }

  const exported = { QUOTES, SAMPLE_MATERIALS, createDefaultState };
  OpenStudy.starterData = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
