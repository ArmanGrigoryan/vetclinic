"""Common dictionary rows shared by every project (EN / NL / FR) and the writer.
A project's scripts/dictionary.py does:  from dictionary_base import COMMON, write ; ROWS = [...domain rows...] ; write(COMMON + ROWS)
Row format: (key, English, Dutch, French). Keys are dotted paths; nl/fr always have exactly the keys of en."""
import json, pathlib

COMMON = [
 ("skip", "Skip to content", "Naar de inhoud", "Aller au contenu"),
 ("nav.language", "Language", "Taal", "Langue"),
 ("nav.admin", "Staff login", "Personeel", "Connexion équipe"),
 ("footer.privacy", "Privacy notice (placeholder)", "Privacyverklaring (plaatshouder)", "Notice de confidentialité (espace réservé)"),
 ("errors.notFound", "Page not found", "Pagina niet gevonden", "Page introuvable"),
 ("errors.home", "Back to home", "Terug naar home", "Retour à l'accueil"),
 ("login.title", "Staff login", "Personeel inloggen", "Connexion équipe"),
 ("login.email", "Email", "E-mail", "E-mail"),
 ("login.password", "Password", "Wachtwoord", "Mot de passe"),
 ("login.submit", "Sign in", "Aanmelden", "Se connecter"),
 ("login.invalid", "Wrong email or password.", "Verkeerd e-mailadres of wachtwoord.", "E-mail ou mot de passe incorrect."),
 ("contact.title", "Contact us", "Neem contact op", "Contactez-nous"),
 ("contact.name", "Your name", "Je naam", "Votre nom"),
 ("contact.email", "Email", "E-mail", "E-mail"),
 ("contact.topic", "Topic", "Onderwerp", "Sujet"),
 ("contact.body", "Your message", "Je bericht", "Votre message"),
 ("contact.bodyHint", "At least 10 characters.", "Minstens 10 tekens.", "Au moins 10 caractères."),
 ("contact.hp", "Leave this field empty", "Laat dit veld leeg", "Laissez ce champ vide"),
 ("contact.submit", "Send message", "Bericht versturen", "Envoyer le message"),
 ("contact.submitting", "Sending…", "Bezig met verzenden…", "Envoi…"),
 ("contact.privacy", "We keep your name, email and message only to answer you.", "We bewaren je naam, e-mail en bericht enkel om je te antwoorden.", "Nous gardons votre nom, e-mail et message uniquement pour vous répondre."),
 ("contact.thanksTitle", "Thank you!", "Bedankt!", "Merci !"),
 ("contact.thanks", "Your message is in. We reply within two working days.", "Je bericht is binnen. We antwoorden binnen twee werkdagen.", "Votre message est bien reçu. Nous répondons sous deux jours ouvrables."),
 ("conterr.INVALID", "Please check the form: a name, a valid email, a topic and a message of at least 10 characters.", "Controleer het formulier: een naam, een geldig e-mailadres, een onderwerp en een bericht van minstens 10 tekens.", "Vérifiez le formulaire : un nom, un e-mail valide, un sujet et un message d'au moins 10 caractères."),
 ("conterr.SPAM", "Your message looks like spam and was not sent.", "Je bericht lijkt spam en werd niet verstuurd.", "Votre message ressemble à du spam et n'a pas été envoyé."),
 ("conterr.TOO_MANY", "Too many messages from this email today.", "Te veel berichten van dit e-mailadres vandaag.", "Trop de messages de cet e-mail aujourd'hui."),
 ("conterr.generic", "Something went wrong. Please try again.", "Er ging iets mis. Probeer het opnieuw.", "Une erreur s'est produite. Veuillez réessayer."),
 ("admin.nav.dashboard", "Dashboard", "Overzicht", "Tableau de bord"),
 ("admin.nav.messages", "Messages", "Berichten", "Messages"),
 ("admin.nav.activity", "Activity", "Activiteit", "Activité"),
 ("admin.nav.signOut", "Sign out", "Afmelden", "Se déconnecter"),
 ("admin.forbidden", "You do not have access to this page.", "Je hebt geen toegang tot deze pagina.", "Vous n'avez pas accès à cette page."),
 ("admin.done", "Saved.", "Opgeslagen.", "Enregistré."),
 ("admin.save", "Save", "Opslaan", "Enregistrer"),
 ("admin.create", "Create", "Maken", "Créer"),
 ("admin.delete", "Delete", "Verwijderen", "Supprimer"),
 ("admin.edit", "Edit", "Bewerken", "Modifier"),
 ("admin.open", "Open", "Openen", "Ouvrir"),
 ("admin.empty", "Nothing here yet.", "Hier staat nog niets.", "Rien ici pour le moment."),
 ("admin.ms.title", "Messages", "Berichten", "Messages"),
 ("admin.ms.markHandled", "Mark handled", "Markeer afgehandeld", "Marquer traité"),
 ("admin.ms.reopen", "Reopen", "Heropenen", "Rouvrir"),
 ("admin.activity.title", "Activity history", "Activiteitengeschiedenis", "Historique d'activité"),
 ("admin.errors.INVALID", "Please check the input.", "Controleer de invoer.", "Vérifiez la saisie."),
 ("admin.errors.NOT_FOUND", "That item does not exist.", "Dat item bestaat niet.", "Cet élément n'existe pas."),
 ("admin.errors.DUPLICATE", "That already exists.", "Dat bestaat al.", "Cela existe déjà."),
 ("admin.errors.SPAM", "Rejected as spam.", "Afgewezen als spam.", "Rejeté comme spam."),
 ("admin.errors.TOO_MANY", "Too many requests.", "Te veel aanvragen.", "Trop de demandes."),
 ("admin.errors.BAD_STATE", "That is not possible in the current state.", "Dat is niet mogelijk in de huidige toestand.", "Ce n'est pas possible dans l'état actuel."),
 ("admin.errors.FORBIDDEN", "You are not allowed to do that.", "Dat mag je niet doen.", "Vous n'êtes pas autorisé à faire cela."),
]

def build(rows, i):
    out = {}
    for row in rows:
        node = out
        parts = row[0].split(".")
        for p in parts[:-1]:
            node = node.setdefault(p, {})
        assert parts[-1] not in node, f"duplicate or conflicting key {row[0]}"
        node[parts[-1]] = row[1 + i]
    return out

def write(rows, root=None):
    root = pathlib.Path(root) if root else pathlib.Path(__file__).resolve().parent.parent
    d = root / "src/app/[lang]/dictionaries"
    d.mkdir(parents=True, exist_ok=True)
    keys = [r[0] for r in rows]
    assert len(keys) == len(set(keys)), "duplicate keys: " + ", ".join(sorted({k for k in keys if keys.count(k) > 1}))
    for i, name in enumerate(("en", "nl", "fr")):
        (d / f"{name}.json").write_text(json.dumps(build(rows, i), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("ok", len(rows), "keys")
