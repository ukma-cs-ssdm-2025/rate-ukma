# Demo student for the live demo

One account for the ІНП demo (slide 7): `demo-student`, email `demo-student@example.invalid`. It is nobody's own account, but it shows the name and a copy of the avatar of the teammate who runs the demo (Kate, with Andrii's yes on 09.12), so the screen looks like her account.
It signs in only with a password: on `/login` press Ctrl+Shift+D (English layout) and enter the username and password.
Microsoft sign-in can never match it.

What it is (`create_demo_student.py`):

- name and avatar: from the student whose email is in `DEMO_STUDENT_LOOKALIKE_EMAIL` (passed over stdin, never in the repo); the avatar is a copy saved as the demo student's own file, because her next Microsoft sign-in deletes her old avatar file;
- a second-year bachelor of «Комп`ютерні науки», programme started in 2025;
- courses: the ones at least half of the real 2025 «Комп`ютерні науки» cohort is enrolled in (counted in the database, nobody's data copied), up to 6 per semester: fall 2025 and spring 2026 to rate, fall 2026 as current;
- no ratings and no plan; `fe_personal_plan` on for this user only, the other flags as everyone has them;
- it stops before any write if `fe_personal_plan` is off for everyone (`everyone=False` overrides the user list); it never switches the flag on for all;
- running it again resets the password, the courses and the plan; it stops if the account has rated anything.

The password is not in the repo. Andrii's copy: `~/.config/rate-ukma/demo-student.env` (mode 600), with `DEMO_STUDENT_USERNAME`, `DEMO_STUDENT_PASSWORD` and `DEMO_STUDENT_LOOKALIKE_EMAIL`.

## Staging (done 08.12.2026, refreshed with the lookalike 09.12.2026)

Created on staging after a dump (`~/dumps/rateukma-before-demo-student-20261208-2108.dump` on the staging host).
Staging admits only staff, superusers and listed emails (`ADMINS_ONLY_ACCESS`), so there the account is `is_staff` with no permissions.
Checked through the API on 09.12: password sign-in 200, `is_student` true, the lookalike's name, avatar URL serves a JPEG, 11 courses, all `can_rate`, 0 rated, `fe_personal_plan` true.

Command, from the repo root:

```bash
set -a; source ~/.config/rate-ukma/demo-student.env; set +a
{ python3 -c 'import json, os; print("import os"); [print(f"os.environ[{json.dumps(k)}] = {json.dumps(os.environ[k])}") for k in ("DEMO_STUDENT_PASSWORD", "DEMO_STUDENT_LOOKALIKE_EMAIL")]; print("os.environ[\"DEMO_STUDENT_STAFF\"] = \"1\"")'
  cat docs/presentations/final-2026/demo-account/create_demo_student.py
} | ssh rate-ukma-staging 'sudo docker exec -i rate_ukma_django_backend_release python manage.py shell'
```

The password and the lookalike's email go through stdin, so it is not in the remote process list or shell history. `json.dumps` writes it as a string literal Python reads back unchanged, whatever quotes or backslashes it holds.

## Live (Andrii's yes 09.12)

Same account, not staff. Dump first, then create:

```bash
set -a; source ~/.config/rate-ukma/demo-student.env; set +a
ssh rate-ukma-live 'mkdir -p ~/dumps && sudo docker exec rate_ukma_postgres pg_dump -Fc -U postgres rateukma > ~/dumps/rateukma-before-demo-student-$(date +%Y%m%d-%H%M).dump && ls -la ~/dumps | tail -1' \
&& { python3 -c 'import json, os; print("import os"); [print(f"os.environ[{json.dumps(k)}] = {json.dumps(os.environ[k])}") for k in ("DEMO_STUDENT_PASSWORD", "DEMO_STUDENT_LOOKALIKE_EMAIL")]'
     cat docs/presentations/final-2026/demo-account/create_demo_student.py
   } | ssh rate-ukma-live 'sudo docker exec -i rate_ukma_django_backend_release python manage.py shell'
```

Side effects on live: one more student account in the analytics numbers (1 334 becomes 1 335 if recounted), and the demo's page views and the rating made in the demo land in `rating_app_productevent` and the ratings.
After the defense, delete the account in this order, because `Student.user` is `SET_NULL` and deleting only the user would leave the student behind: in `/admin` delete the Student whose email is `demo-student@example.invalid` first (its enrolments, ratings and plan go with it), then the user `demo-student`, then remove its avatar file, `avatars/demo-student-*` under the media root, since deleting the row leaves the file:

```bash
ssh rate-ukma-live 'sudo docker exec rate_ukma_django_backend_release sh -c "ls \$MEDIA_ROOT/avatars/demo-student-* && rm \$MEDIA_ROOT/avatars/demo-student-*"'
```

Check the `ls` output names only `demo-student-…` files before the `rm` runs; the same on `rate-ukma-staging` with `sudo -n docker`.
