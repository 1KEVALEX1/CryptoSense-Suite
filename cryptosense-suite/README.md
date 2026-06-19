# CryptoSense Suite — Terminal & Extensión de Análisis Algorítmico

CryptoSense Suite es un ecosistema de análisis técnico en tiempo real para criptoactivos conectado a la API y WebSockets de Binance. El proyecto está diseñado bajo una arquitectura modular que separa el núcleo de cálculo matemático de las interfaces de usuario, ofreciendo dos soluciones de visualización complementarias: una plataforma web independiente y una extensión de navegador inyectable.

##  Estructura del Ecosistema

1. **CryptoSense Web (`/cryptosense-web`):** Un panel de control (Dashboard) centralizado e independiente a pantalla completa que incluye gráficas avanzadas de precios mediante Chart.js, simulador de P&L, libro de órdenes y un desglose detallado del score algorítmico ponderado.
2. **CryptoSense Extension (`/cryptosense-extension`):** Una extensión para navegadores basados en Chromium diseñada para integrarse directamente sobre la interfaz de **TradingView**, permitiendo al usuario visualizar los análisis algorítmicos sin abandonar sus gráficos nativos.

---

## Instrucciones de Instalación y Despliegue

### 1. CryptoSense Web (Dashboard Independiente)
La plataforma web utiliza módulos nativos de JavaScript (`ES Modules`) para mantener un código limpio y escalable. Debido a las políticas de seguridad del navegador (CORS), **debe ser ejecutada mediante un servidor local**.

* **Paso 1:** Abre la carpeta `/cryptosense-web` en tu entorno de desarrollo (ej. VS Code).
* **Paso 2:** Inicia un servidor local (ej. utilizando la extensión *Live Server* de VS Code o ejecutando `python -m http.server` en tu terminal).
* **Paso 3:** Accede a la dirección local generada (ej. `http://localhost:5500`) desde cualquier navegador web.
* **Paso 4:** Haz clic en el botón `⚡ CONECTAR` para inicializar el flujo de datos por WebSockets.

### 2. CryptoSense Extension (Integración con TradingView)
La extensión automatiza la lectura de mercado e inyecta el panel técnico lateral directamente en el DOM de TradingView.

* **Paso 1:** Abre tu navegador web (Chrome, Brave o Edge) y navega a `chrome://extensions/`.
* **Paso 2:** Activa el **"Modo desarrollador"** en la esquina superior derecha.
* **Paso 3:** Haz clic en el botón **"Cargar descomprimida"** (Load unpacked) en la esquina superior izquierda.
* **Paso 4:** Selecciona la carpeta `/cryptosense-extension` de este repositorio (la carpeta que contiene el archivo `manifest.json`).
* **Paso 5:** Entra a la página web de `TradingView` en una pestaña nueva para ver el panel inyectado en acción.

---

##  Núcleo Algorítmico (Lógica de Negocio)
Ambas soluciones de software consumen un motor de análisis matemático idéntico encargado de procesar la data cruda de mercado:
* **RSI (14):** Identificación de zonas de sobrecompra y sobreventa estructural.
* **MACD & Crossovers:** Captura de momentum mediante cruces de líneas y análisis de histograma.
* **Tendencia EMAs:** Filtro de dirección macro mediante la alineación exponencial de 20, 50 y 200 periodos.
* **Bollinger Bands:** Monitoreo de volatilidad y contracción de bandas (Squeeze).
* **Flujo de Volumen:** Análisis cuantitativo de presión compradora/vendedora en las últimas velas.

Este motor calcula un **Score Ponderado (-100 a +100)** y un porcentaje de confianza estadística para mitigar señales falsas en mercados planos.