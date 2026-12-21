import { AnimatePresence, motion } from 'motion/react';
import { describeWeather } from './weather';
import { WeatherIcon } from './WeatherIcon';
import { useWeather } from './weatherStore';
import styles from './Weather.module.css';

/** «☁ 14° / Nublado»: a quiet reading in the greeting's free corner. */
export function WeatherBadge() {
  const weather = useWeather();
  const info = weather && describeWeather(weather.reading.code);
  const where = weather?.place.name ? ` en ${weather.place.name}` : '';

  return (
    <AnimatePresence initial>
      {weather && info && (
        <motion.p
          key="weather"
          className={styles.badge}
          aria-label={`${weather.reading.temp} grados, ${info.label.toLowerCase()}${where}`}
          title={`${info.label}${where}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ delay: 0.42, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className={styles.now} aria-hidden="true">
            <WeatherIcon kind={info.kind} isDay={weather.reading.isDay} />
            <span className={styles.temp}>
              {weather.reading.temp}
              <span className={styles.deg}>°</span>
            </span>
          </span>
          <span className={styles.label} aria-hidden="true">
            {info.label}
          </span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}
