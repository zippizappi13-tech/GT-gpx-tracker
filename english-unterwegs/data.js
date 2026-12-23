// English unterwegs – Lerninhalte
// Format je Satz: [Deutsch, Englisch, Aussprachehilfe]
const TOPICS = [
  {
    id: "alltag", icon: "☀️", title: "Kennenlernen & Alltag",
    intro: "Freundlich grüßen, sich vorstellen und im Gespräch bleiben.",
    sentences: [
      ["Guten Morgen, wie geht es Ihnen?", "Good morning, how are you?", "gud MOR-ning, hau ar ju"],
      ["Mir geht es gut, danke. Und Ihnen?", "I am fine, thank you. And you?", "ai äm fain, thänk ju. änd ju"],
      ["Ich heiße … und ich komme aus Deutschland.", "My name is … and I come from Germany.", "mai neim is … änd ai kamm from Dschör-mä-ni"],
      ["Freut mich, Sie kennenzulernen.", "Nice to meet you.", "nais tu miit ju"],
      ["Sprechen Sie bitte etwas langsamer.", "Please speak a little more slowly.", "pliis spiik ä LIT-tel mor SLOU-li"],
      ["Können Sie das bitte wiederholen?", "Could you repeat that, please?", "kud ju ri-PIIT thät, pliis"],
      ["Ich verstehe nicht ganz.", "I do not understand exactly.", "ai du not an-der-STÄND ig-SÄKT-li"],
      ["Was bedeutet dieses Wort?", "What does this word mean?", "wot das this wörd miin"],
      ["Vielen Dank für Ihre Hilfe.", "Thank you very much for your help.", "thänk ju WE-ri matsch for jor help"],
      ["Auf Wiedersehen und einen schönen Tag!", "Goodbye and have a nice day!", "gud-BAI änd häw ä nais dei"]
    ]
  },
  {
    id: "hotel", icon: "🏕️", title: "Hotel & Campingplatz",
    intro: "Ankommen, einchecken und sich wohlfühlen.",
    sentences: [
      ["Ich habe ein Zimmer für zwei Nächte reserviert.", "I have booked a room for two nights.", "ai häw bukt ä ruum for tu naits"],
      ["Haben Sie noch ein ruhiges Zimmer frei?", "Do you have a quiet room available?", "du ju häw ä KWAI-et ruum ä-WEI-lä-bel"],
      ["Um wie viel Uhr gibt es Frühstück?", "What time is breakfast?", "wot taim is BREK-fäst"],
      ["Gibt es hier WLAN?", "Is there Wi-Fi here?", "is thär WAI-fai hiir"],
      ["Ich hätte gern einen Stellplatz für eine Nacht.", "I would like a pitch for one night, please.", "ai wud laik ä pitsch for wan nait, pliis"],
      ["Wo sind die Duschen und Toiletten?", "Where are the showers and toilets?", "wär ar thä SCHAU-ers änd TOI-lets"],
      ["Kann ich hier Strom anschließen?", "Can I connect to electricity here?", "kän ai kä-NEKT tu i-lek-TRI-si-ti hiir"],
      ["Ist der Platz auch für einen VW-Bus geeignet?", "Is the pitch suitable for a camper van?", "is thä pitsch SUU-tä-bel for ä KÄM-per wän"],
      ["Wann muss ich auschecken?", "What time do I have to check out?", "wot taim du ai häw tu tschek aut"],
      ["Es war sehr schön hier, vielen Dank.", "It was lovely here, thank you very much.", "it wos LAW-li hiir, thänk ju WE-ri matsch"]
    ]
  },
  {
    id: "essen", icon: "🍞", title: "Essen & Einkaufen",
    intro: "Im Café, Restaurant und Laden sicher bestellen.",
    sentences: [
      ["Ich hätte gern einen Kaffee mit Milch.", "I would like a coffee with milk, please.", "ai wud laik ä KO-fi with milk, pliis"],
      ["Haben Sie ein vegetarisches Gericht?", "Do you have a vegetarian dish?", "du ju häw ä wedschi-TE-ri-än disch"],
      ["Das sieht sehr lecker aus.", "That looks very delicious.", "thät luks WE-ri di-LI-schös"],
      ["Die Rechnung, bitte.", "The bill, please.", "thä bill, pliis"],
      ["Kann ich mit Karte bezahlen?", "Can I pay by card?", "kän ai pei bai kard"],
      ["Wie viel kostet das?", "How much does this cost?", "hau matsch das this kost"],
      ["Ich suche frisches Brot und Käse.", "I am looking for fresh bread and cheese.", "ai äm LU-king for fresch bred änd tschiis"],
      ["Haben Sie auch regionale Produkte?", "Do you also have local products?", "du ju OL-sou häw LOU-kel PRO-dakts"],
      ["Eine Tüte, bitte.", "A bag, please.", "ä bäg, pliis"],
      ["Vielen Dank, das ist alles.", "Thank you, that is all.", "thänk ju, thät is ol"]
    ]
  },
  {
    id: "weg", icon: "🧭", title: "Weg fragen & unterwegs",
    intro: "Sich orientieren – zu Fuß, mit Bus und Bahn.",
    sentences: [
      ["Entschuldigung, wo ist der Bahnhof?", "Excuse me, where is the station?", "ik-SKJUS mi, wär is thä STEI-schen"],
      ["Wie komme ich zum Stadtzentrum?", "How do I get to the town centre?", "hau du ai get tu thä taun SEN-ter"],
      ["Ist es weit von hier?", "Is it far from here?", "is it far from hiir"],
      ["Kann ich dorthin zu Fuß gehen?", "Can I walk there?", "kän ai wok thär"],
      ["Wo fährt der Bus nach … ab?", "Where does the bus to … leave from?", "wär das thä bas tu … liiv from"],
      ["Eine Fahrkarte nach …, bitte.", "A ticket to …, please.", "ä TI-kit tu …, pliis"],
      ["Muss ich umsteigen?", "Do I have to change trains?", "du ai häw tu tscheindsch treins"],
      ["Können Sie mir das auf der Karte zeigen?", "Can you show me on the map?", "kän ju schou mi on thä mäp"],
      ["Ich habe mich verlaufen.", "I have lost my way.", "ai häw lost mai wei"],
      ["Vielen Dank, jetzt finde ich den Weg.", "Thank you, now I can find my way.", "thänk ju, nau ai kän faind mai wei"]
    ]
  },
  {
    id: "pferde", icon: "🐴", title: "Pferde",
    intro: "Im Stall, beim Reiten und im Gespräch über Pferde.",
    sentences: [
      ["Ich liebe Pferde.", "I love horses.", "ai law HOR-sis"],
      ["Wie heißt dieses Pferd?", "What is this horse called?", "wot is this hors kold"],
      ["Ist das Pferd ruhig und freundlich?", "Is the horse calm and friendly?", "is thä hors kam änd FREND-li"],
      ["Darf ich das Pferd streicheln?", "May I stroke the horse?", "mei ai strouk thä hors"],
      ["Ich reite seit vielen Jahren.", "I have been riding for many years.", "ai häw biin RAI-ding for ME-ni jiirs"],
      ["Gibt es hier schöne Reitwege?", "Are there nice riding trails here?", "ar thär nais RAI-ding treils hiir"],
      ["Das Pferd braucht Wasser und Heu.", "The horse needs water and hay.", "thä hors niids WO-ter änd hei"],
      ["Bitte langsam, ich bin noch Anfängerin.", "Slowly, please. I am still a beginner.", "SLOU-li, pliis. ai äm stil ä bi-GI-ner"],
      ["Wo ist der Stall?", "Where is the stable?", "wär is thä STEI-bel"],
      ["Es war ein wunderbarer Ausritt.", "It was a wonderful ride.", "it wos ä WAN-der-ful raid"]
    ]
  },
  {
    id: "rad", icon: "🚲", title: "Radfahren",
    intro: "Auf dem Radweg, bei einer Pause und bei einer Panne.",
    sentences: [
      ["Ich fahre sehr gern Fahrrad.", "I really enjoy cycling.", "ai RI-li in-DSCHOI SAI-kling"],
      ["Gibt es einen Radweg am Fluss entlang?", "Is there a cycle path along the river?", "is thär ä SAI-kel path ä-LONG thä RI-wer"],
      ["Wie viele Kilometer sind es bis zum See?", "How many kilometres is it to the lake?", "hau ME-ni KI-lo-mi-ters is it tu thä leik"],
      ["Ich mache hier eine kleine Pause.", "I am taking a short break here.", "ai äm TEI-king ä schort breik hiir"],
      ["Mein Reifen ist platt.", "My tyre is flat.", "mai TAI-er is flät"],
      ["Haben Sie eine Luftpumpe?", "Do you have a bicycle pump?", "du ju häw ä BAI-si-kel pamp"],
      ["Wo kann ich mein Fahrrad abstellen?", "Where can I park my bicycle?", "wär kän ai park mai BAI-si-kel"],
      ["Die Landschaft ist wunderschön.", "The landscape is beautiful.", "thä LÄND-skeip is BJU-ti-ful"],
      ["Ist die Strecke steil?", "Is the route steep?", "is thä ruut stiip"],
      ["Heute bin ich dreißig Kilometer gefahren.", "Today I cycled thirty kilometres.", "tu-DEI ai SAI-keld THÖR-ti KI-lo-mi-ters"]
    ]
  },
  {
    id: "vwbus", icon: "🚐", title: "VW-Bus, Camping & Werkstatt",
    intro: "Unterwegs mit dem Bus – tanken, parken, Hilfe holen.",
    sentences: [
      ["Wir reisen mit unserem VW-Bus.", "We are travelling in our camper van.", "wi ar TRÄ-wä-ling in aur KÄM-per wän"],
      ["Dürfen wir hier über Nacht stehen?", "May we stay here overnight?", "mei wi stei hiir OU-wer-nait"],
      ["Wo ist die nächste Tankstelle?", "Where is the nearest petrol station?", "wär is thä NI-rest PE-trel STEI-schen"],
      ["Der Motor macht ein komisches Geräusch.", "The engine is making a strange noise.", "thä EN-dschin is MEI-king ä streindsch nois"],
      ["Die Batterie ist leer.", "The battery is flat.", "thä BÄ-tä-ri is flät"],
      ["Können Sie sich das bitte ansehen?", "Could you have a look at it, please?", "kud ju häw ä luk ät it, pliis"],
      ["Wie lange dauert die Reparatur?", "How long will the repair take?", "hau long wil thä ri-PÄR teik"],
      ["Wir brauchen Wasser für den Tank.", "We need water for the tank.", "wi niid WO-ter for thä tänk"],
      ["Gibt es hier einen ruhigen Parkplatz?", "Is there a quiet car park here?", "is thär ä KWAI-et kar park hiir"],
      ["Morgen fahren wir weiter ans Meer.", "Tomorrow we are driving on to the sea.", "tu-MO-rou wi ar DRAI-wing on tu thä sii"]
    ]
  },
  {
    id: "ferne", icon: "✈️", title: "Ferne Länder & Flughafen",
    intro: "Am Flughafen, an der Grenze und in fernen Ländern.",
    sentences: [
      ["Wo ist mein Gate?", "Where is my gate?", "wär is mai geit"],
      ["Mein Flug hat Verspätung.", "My flight is delayed.", "mai flait is di-LEID"],
      ["Ich habe nur Handgepäck.", "I only have hand luggage.", "ai OUN-li häw händ LA-gidsch"],
      ["Mein Koffer ist nicht angekommen.", "My suitcase has not arrived.", "mai SUUT-keis häs not ä-RAIWD"],
      ["Ich bleibe zwei Wochen in diesem Land.", "I am staying in this country for two weeks.", "ai äm STEI-ing in this KAN-tri for tu wiiks"],
      ["Ich möchte gern die Altstadt sehen.", "I would like to see the old town.", "ai wud laik tu sii thi ould taun"],
      ["Wann öffnet das Museum?", "When does the museum open?", "wen das thä mju-SI-äm OU-pen"],
      ["Kann ich hier ein Foto machen?", "May I take a photo here?", "mei ai teik ä FOU-tou hiir"],
      ["Die Menschen hier sind sehr freundlich.", "The people here are very friendly.", "thä PII-pel hiir ar WE-ri FREND-li"],
      ["Diese Reise werde ich nie vergessen.", "I will never forget this journey.", "ai wil NE-wer for-GET this DSCHÖR-ni"]
    ]
  },
  {
    id: "notfall", icon: "❤️", title: "Notfall & Gesundheit",
    intro: "Wichtige Sätze, wenn es schnell gehen muss.",
    sentences: [
      ["Ich brauche Hilfe, bitte.", "I need help, please.", "ai niid help, pliis"],
      ["Rufen Sie bitte einen Arzt.", "Please call a doctor.", "pliis kol ä DOK-ter"],
      ["Mir ist schwindelig.", "I feel dizzy.", "ai fiil DI-si"],
      ["Ich habe Schmerzen im Bein.", "I have pain in my leg.", "ai häw pein in mai leg"],
      ["Wo ist die nächste Apotheke?", "Where is the nearest pharmacy?", "wär is thä NI-rest FAR-mä-si"],
      ["Ich brauche meine Medikamente.", "I need my medication.", "ai niid mai me-di-KEI-schen"],
      ["Ich bin allergisch gegen …", "I am allergic to …", "ai äm ä-LÖR-dschik tu …"],
      ["Ich habe mein Handy verloren.", "I have lost my phone.", "ai häw lost mai foun"],
      ["Können Sie meine Familie anrufen?", "Can you call my family?", "kän ju kol mai FÄ-mi-li"],
      ["Es geht mir schon besser, danke.", "I am feeling better now, thank you.", "ai äm FII-ling BE-ter nau, thänk ju"]
    ]
  }
];

const MOTIVATION = [
  "Jeder Satz ist ein kleiner Schritt in die weite Welt.",
  "Fünf Minuten heute sind mehr wert als eine Stunde irgendwann.",
  "Fehler sind kein Problem – sie zeigen, dass Sie lernen.",
  "Sie müssen nicht perfekt sprechen. Freundlich reicht oft schon.",
  "Ein neuer Satz am Tag – und die Reise wird leichter.",
  "Wer unterwegs ist, lernt am schnellsten. Weiter so!",
  "Auch kleine Fortschritte zählen. Sie sammeln sich.",
  "Mutig sprechen ist wichtiger als fehlerfrei sprechen."
];

const LEVELS = [
  { points: 0, name: "Etappe 1: Vor der Haustür" },
  { points: 50, name: "Etappe 2: Erste Reise" },
  { points: 150, name: "Etappe 3: Unterwegs sicher" },
  { points: 300, name: "Etappe 4: Weite Welt" },
  { points: 500, name: "Etappe 5: Ferne Länder" },
  { points: 800, name: "Etappe 6: Weltentdeckerin" }
];
