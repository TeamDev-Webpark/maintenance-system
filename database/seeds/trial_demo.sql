-- Local development only. Run the entire script in one DBeaver connection.
-- Trial keys and sessions will be issued by the API when it is implemented.
USE maintenance_trial_dev;

START TRANSACTION;

INSERT INTO organizations (name, email)
SELECT demo.name, demo.email
FROM (
    SELECT 'องค์กรทดสอบ A' AS name, 'trial-a@example.test' AS email
    UNION ALL
    SELECT 'องค์กรทดสอบ B', 'trial-b@example.test'
) AS demo
WHERE NOT EXISTS (
    SELECT 1 FROM organizations AS existing WHERE existing.email = demo.email
);

-- Use the same reference in both organizations to exercise tenant scoping.
INSERT INTO work_orders (
    organization_id, request_id, idempotency_key, asset_id, asset_name,
    asset_location, issue_summary, priority, category, reported_by
)
SELECT org.id, 'DEMO-001', 'trial-seed-demo-001', demo.asset_id, demo.asset_name,
       demo.asset_location, demo.issue_summary, demo.priority, demo.category, org.email
FROM (
    SELECT 'trial-a@example.test' AS email,
           'DEMO-MOTOR-A' AS asset_id,
           'มอเตอร์สายพาน' AS asset_name,
           'อาคาร A' AS asset_location,
           'มอเตอร์มีเสียงดังผิดปกติ' AS issue_summary,
           'high' AS priority,
           'electrical' AS category
    UNION ALL
    SELECT 'trial-b@example.test', 'DEMO-AC-B', 'เครื่องปรับอากาศ',
           'อาคาร B', 'เครื่องปรับอากาศไม่เย็น', 'medium', 'facility'
) AS demo
JOIN organizations AS org ON org.email = demo.email
WHERE NOT EXISTS (
    SELECT 1
    FROM work_orders AS existing
    WHERE existing.organization_id = org.id
      AND existing.idempotency_key = 'trial-seed-demo-001'
);

INSERT INTO work_order_events (work_order_id, actor, event_type)
SELECT work_order.id, 'trial-demo-seed', 'created'
FROM work_orders AS work_order
JOIN organizations AS org ON org.id = work_order.organization_id
WHERE org.email IN ('trial-a@example.test', 'trial-b@example.test')
  AND work_order.idempotency_key = 'trial-seed-demo-001'
  AND NOT EXISTS (
      SELECT 1
      FROM work_order_events AS existing
      WHERE existing.work_order_id = work_order.id
        AND existing.event_type = 'created'
  );

COMMIT;

SELECT org.email, work_order.request_id, work_order.asset_name, work_order.status
FROM organizations AS org
JOIN work_orders AS work_order ON work_order.organization_id = org.id
WHERE org.email IN ('trial-a@example.test', 'trial-b@example.test')
  AND work_order.idempotency_key = 'trial-seed-demo-001'
ORDER BY org.email;
