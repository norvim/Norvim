# Norvim Admin Security Update

## Changes
- Admin dashboard HTML pages (`admin.html`, applicant admin, employer admin) are served only after the server validates the signed HttpOnly admin-session cookie. Direct unauthenticated visits redirect to the private admin sign-in route.
- The admin sign-in path is now `/norvim-private-admin-7f3c91`. The former `/admin-login.html` and `/norvim-control` paths redirect to it.
- Successful admin login sets an HttpOnly, SameSite=Strict cookie and issues an 8-hour JWT.
- Admin pages automatically sign out after 10 minutes without activity. Activity is shared across admin tabs in the same browser.
- Admin logout clears browser token state and the HttpOnly cookie.
- Admin login is temporarily rate-limited after five failed attempts from one IP.
- Added a Change Admin Password form. New passwords must be at least 12 characters and contain letters and numbers. Changing the password revokes previously issued admin tokens and signs the current browser out.
- Admin API authentication checks that the admin account still exists and rejects tokens issued before the admin password was changed.
- Admin dashboard pages are marked no-store and noindex.

## Deployment and testing notes
- Run `node --check server.js` and checks for changed browser scripts before deployment.
- Test login, opening dashboard pages directly while logged out, 10-minute idle logout, activity in multiple tabs, manual logout, password change, and login with the new password on the live Render deployment.
- The private sign-in path is an additional obscurity measure, not a substitute for strong credentials. Anyone who knows the path still cannot enter the dashboard without the admin password and a valid session.
- A live Render/MongoDB test has not been performed in this build environment.
