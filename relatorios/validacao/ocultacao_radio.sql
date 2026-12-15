SELECT sensor_id, count(*) AS n,
       json_agg(json_build_array(floor(extract(epoch FROM ts)*1000)::bigint, valor,
                                 floor(extract(epoch FROM recebido_em)*1000)::bigint,
                                 raw->>'thr_dbm',raw->>'fw',raw->>'raio_m') ORDER BY ts,id) AS ticks
FROM public.leituras_brutas
WHERE ts >= '2026-12-14 10:00+00' AND ts < '2026-12-14 15:00+00'
GROUP BY sensor_id ORDER BY sensor_id;
