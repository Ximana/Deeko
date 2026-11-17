import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

/**
 * Pequena entrada animada (fade + subida) usada nos ecrãs de autenticação
 * para dar uma sensação mais viva/moderna sem depender de libs extra.
 */
export default function VistaFade({ children, delay = 0, style, duration = 420 }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration, delay, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration, delay, useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY, duration, delay]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}
