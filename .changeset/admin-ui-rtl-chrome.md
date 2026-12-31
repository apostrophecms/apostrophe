---
"apostrophe": minor
---

The admin UI top bar, context bar, user menu and other context menus, and notifications now follow the direction of the admin UI language. When the admin UI language is one whose `direction` is `rtl`, they are laid out right-to-left. The admin UI language has to be offered through `adminLocales` or `defaultAdminLocale` for this to apply, so sites that offer none keep the left-to-right admin UI. Modals, form fields and the document manager still follow the content locale for now.
