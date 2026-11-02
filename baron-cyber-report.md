**VECTOR 1: SESSION / TOKEN REPLAY & ROLE TAMPERING**

The attacker's attempt to modify the JWT claims or directly update 'profiles.role' will fail. Supabase JWT role claims are ignored, and roles are evaluated dynamically inside PostgreSQL using a SECURITY DEFINER helper public.is_admin(). The direct UPDATE on "profiles" is restricted via column-level grant, allowing only "preferred_locale" to be updatable by authenticated users. RLS read policies strictly match "student_id = auth.uid()". Therefore, this vector is IMMUNE.

**VECTOR 2: SECOND-ORDER IDEMPOTENCY BYPASS**

The attacker's attempt to send two concurrent requests with slightly modified timestamps or different idempotency keys for the same due_id will fail. The function acquires an explicit row-level lock: "SELECT ... FROM dues WHERE id = p_due_id FOR UPDATE;". It immediately checks: "IF EXISTS (SELECT 1 FROM payments WHERE due_id = p_due_id) THEN RAISE EXCEPTION 'due already paid'; END IF;". A unique index exists on payments(due_id). Therefore, this vector is IMMUNE.

**VECTOR 3: RPC EXPLOITATION & INPUT FUZZING**

The attacker's attempt to pass boundary-breaking inputs to "create_manual_due" (e.g. negative amount, SQL special characters in currency, unassigned enrollment_id) will fail. Currency is strictly validated: "IF p_currency NOT IN ('EGP','SAR','AED') THEN RAISE EXCEPTION ...". Amount is strictly validated: "IF p_amount_minor <= 0 THEN RAISE EXCEPTION ...". Enrollment existence is verified. Arguments are parameterized typed bind variables. Therefore, this vector is IMMUNE.

**Red Team Verdict**

All three vectors are IMMUNE. The enterprise web system has robust input validation, strict database locking, and well-implemented RLS policies that prevent attackers from successfully exploiting these attack vectors.