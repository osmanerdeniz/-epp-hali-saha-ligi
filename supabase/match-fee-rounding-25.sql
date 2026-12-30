-- Use 25 TL increments for newly calculated match fees.
-- Keep published records, manual overrides, authorization and payment history unchanged.
DO $fee_rounding$
DECLARE
  spec record;
  definition text;
  old_count integer;
  new_count integer;
BEGIN
  FOR spec IN SELECT * FROM (VALUES
    ('public.get_match_fee(uuid)', 'ceil(unit/50)*50', 'ceil(unit/25)*25'),
    ('public.publish_match_fee(uuid,numeric)', 'ceil(total/n/50)*50', 'ceil(total/n/25)*25')
  ) AS specs(signature, old_formula, new_formula)
  LOOP
    SELECT pg_get_functiondef(spec.signature::regprocedure) INTO definition;
    old_count := (length(definition)-length(replace(definition,spec.old_formula,'')))/length(spec.old_formula);
    new_count := (length(definition)-length(replace(definition,spec.new_formula,'')))/length(spec.new_formula);
    IF old_count=1 AND new_count=0 THEN
      EXECUTE replace(definition,spec.old_formula,spec.new_formula);
    ELSIF old_count<>0 OR new_count<>1 THEN
      RAISE EXCEPTION 'Unexpected fee formula in %',spec.signature;
    END IF;
  END LOOP;
END;
$fee_rounding$;
