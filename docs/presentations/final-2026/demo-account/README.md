# Demo student for the live demo

One account that belongs to nobody, for the ІНП demo (slide 7): `demo-student`, email `demo-student@example.invalid`.
It signs in only with a password: on `/login` press Ctrl+Shift+D (English layout) and enter the username and password.
Microsoft sign-in can never match it.

What it is (`create_demo_student.py`):

- a second-year bachelor of «Інженерія програмного забезпечення», programme started in 2025;
- courses: the ones at least half of the real 2025 ІПЗ cohort is enrolled in (counted in the database, nobody's data copied), up to 6 per semester: fall 2025 and spring 2026 to rate, fall 2026 as current;
- no ratings and no plan; `fe_personal_plan` on for this user only, the other flags as everyone has them;
- running it again resets the password, the courses and the plan; it stops if the account has rated anything.

The password is not in the repo. Andrii's copy: `~/.config/rate-ukma/demo-student.env` (mode 600), with `DEMO_STUDENT_USERNAME` and `DEMO_STUDENT_PASSWORD`.

## Staging (done 08.12.2026)

Created on staging after a dump (`~/dumps/rateukma-before-demo-student-20261208-2108.dump` on the staging host).
Staging admits only staff, superusers and listed emails (`ADMINS_ONLY_ACCESS`), so there the account is `is_staff` with no permissions.
Checked through the API: password sign-in 200, `is_student` true, 14 courses, all `can_rate`, 0 rated, `fe_personal_plan` true.

Command, from the repo root:

```bash
source ~/.config/rate-ukma/demo-student.env
{ printf 'import os\nos.environ["DEMO_STUDENT_PASSWORD"] = "%s"\nos.environ["DEMO_STUDENT_STAFF"] = "1"\n' "$DEMO_STUDENT_PASSWORD"
  cat docs/presentations/final-2026/demo-account/create_demo_student.py
} | ssh rate-ukma-staging 'sudo docker exec -i rate_ukma_django_backend_release python manage.py shell'
```

The password goes through stdin, so it is not in the remote process list or shell history.

## Live (needs Andrii's OK, not run)

Same account, not staff. Dump first, then create:

```bash
source ~/.config/rate-ukma/demo-student.env
ssh rate-ukma-live 'mkdir -p ~/dumps && sudo docker exec rate_ukma_postgres pg_dump -Fc -U postgres rateukma > ~/dumps/rateukma-before-demo-student-$(date +%Y%m%d-%H%M).dump && ls -la ~/dumps | tail -1' \
&& { printf 'import os\nos.environ["DEMO_STUDENT_PASSWORD"] = "%s"\n' "$DEMO_STUDENT_PASSWORD"
     cat docs/presentations/final-2026/demo-account/create_demo_student.py
   } | ssh rate-ukma-live 'sudo docker exec -i rate_ukma_django_backend_release python manage.py shell'
```

Side effects on live: one more student account in the analytics numbers (1 334 becomes 1 335 if recounted), and the demo's page views and the rating made in the demo land in `rating_app_productevent` and the ratings.
Remove the demo rating in `/admin` after the defense, or the next run of the script stops.
