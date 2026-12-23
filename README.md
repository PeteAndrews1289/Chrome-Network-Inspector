# Chrome Network Inspector

A lightweight, high-performance Chrome extension built on **Manifest V3** that allows developers to inspect, filter, and export network traffic and raw payloads directly from a Chrome Side Panel. Designed as a rapid, always-available alternative to the standard Chrome DevTools Network tab.

## 🚀 Features

- **Native Side Panel Integration**: Lives in the Chrome side panel, allowing you to monitor traffic seamlessly alongside your browsing without managing separate DevTools windows.
- **Deep Payload Inspection**: Toggle into "Advanced Mode" to attach the `chrome.debugger` API. This allows you to dive into the raw response bodies (JSON, HTML) and POST payloads of incoming API calls.
- **Efficient Memory Management**: Keeps a lightweight memory footprint by only storing request metadata (headers, timings). Massive response payloads are fetched dynamically on-demand from the browser's internal cache rather than bloating extension RAM.
- **JSON Export**: Export recorded network traffic with a single click. When Advanced Mode is active, the export engine sequentially pulls all raw payloads and bundles them into the final JSON file for deep offline analysis.
- **Live Filtering**: Instantly filter hundreds of requests by method, URL, or resource type (XHR/Fetch, WebSockets, Images, etc.).
- **Automatic Dark Mode**: UI automatically adjusts to your system's `prefers-color-scheme`.

## 🛠 Technical Architecture

- **Manifest V3 Standard**: Fully compliant with the latest Chrome extension security and background execution standards.
- **Service Worker (`background.js`)**: Orchestrates the underlying APIs. Uses `chrome.webRequest` for lightweight, invisible metadata monitoring, and `chrome.debugger` for deep payload interception.
- **Cross-context Messaging**: Uses `chrome.runtime.sendMessage` to maintain a real-time stream of network data bridging the ephemeral service worker and the Side Panel UI.
- **DOM-based Rendering**: Zero dependencies. Vanilla JavaScript, HTML, and CSS are used to ensure immediate load times and minimal performance overhead.

## 📦 Installation

This extension is built for development and is not currently published on the Chrome Web Store. To install it locally:

1. Clone this repository to your local machine:
   ```bash
   git clone https://github.com/PeteAndrews1289/Chrome-Network-Inspector.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** by toggling the switch in the top right corner.
4. Click the **Load unpacked** button in the top left.
5. Select the directory where you cloned this repository.
6. The extension is now installed! Click the extension puzzle piece in your browser toolbar to open the Network Inspector side panel.

## 📖 Usage

- **Basic Mode**: Just open the side panel and browse. You will instantly see all requests logged with their Method, Status Code, Duration, and Headers.
- **Advanced Mode**: Check the "Capture Payloads" box in the toolbar. Click on any row to open the Detail Pane, and switch to the **Response** tab to view the raw downloaded data. 
- **Preserve Log**: By default, the inspector clears its history when you navigate to a new page to save memory. Check "Preserve Log" to track a sequence of events across multiple page loads.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
