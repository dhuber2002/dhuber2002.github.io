// Einstellungen deiner App.
// Die Project URL und der Publishable Key dürfen öffentlich sein: Den Zugriff schützen
// die Sicherheitsregeln (Row Level Security) in der Datenbank.
// NIEMALS hier eintragen: service_role / secret key, Datenbank-Passwort, Claude-API-Schlüssel.
window.NZ_CONFIG = {
  supabaseUrl: 'https://kgmmsfdizersmavbqnwv.supabase.co',
  supabaseKey: 'sb_publishable_uwTwVDmY9RkeENCuRDUIOg_IbS_AMnP',

  // KI-Funktionen (Konsolidieren, Frag dein Wissen, Einordnen, HubSpot, Text aus Bild).
  // Erst auf true setzen, wenn die Edge Function "claude" eingerichtet ist (siehe ANLEITUNG.md, Schritt 6).
  aiEnabled: false,

  // Welche Claude-Modelle für welche Aufgaben genutzt werden.
  // quick = einfache Einordnung, default = normale Antworten, complex = Wissen konsolidieren.
  models: {
    quick: 'claude-haiku-5-5',
    default: 'claude-sonnet-5-5',
    complex: 'claude-sonnet-5-5'
  }
};
