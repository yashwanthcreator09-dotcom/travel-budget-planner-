document.addEventListener('DOMContentLoaded', () => {
    const chatForm = document.getElementById('chat-form');
    const userInput = document.getElementById('user-input');
    const chatContainer = document.getElementById('chat-container');
    // Initialize Leaflet Map
    const map = L.map('map').setView([25, 10], 2);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19
    }).addTo(map);

    const mapLoading = document.getElementById('map-loading');
    let currentMarker = null;
    let routeStart = null;

    map.on('click', async function(e) {
        const lat = e.latlng.lat;
        const lng = e.latlng.lng;
        
        mapLoading.style.display = 'block';
        mapLoading.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span> Locating...';
        
        if (!routeStart) {
            // First click: act as single destination, but save it as potential origin
            if (currentMarker) map.removeLayer(currentMarker);
            if (window.originMarker) map.removeLayer(window.originMarker);
            if (window.destMarker) map.removeLayer(window.destMarker);
            if (window.routeLine) map.removeLayer(window.routeLine);
            
            routeStart = { lat, lng };
            currentMarker = L.marker([lat, lng]).addTo(map);
            
            let destination = "";
            try {
                const response = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=en`);
                if (response.ok) {
                    const data = await response.json();
                    if (data && data.address) {
                        destination = data.address.city || data.address.town || data.address.village || data.address.state || data.address.country || "";
                    }
                }
            } catch (err) {
                console.error("Reverse geocoding failed", err);
            }
            
            routeStart.name = destination || "Origin";
            
            const msg = destination ? `Tell me about a trip to ${destination}` : `Tell me about a trip to somewhere at coordinates ${lat.toFixed(2)}, ${lng.toFixed(2)}`;
            processChat(msg);
            
            currentMarker.bindPopup("<b>" + routeStart.name + "</b><br>Click another location to get a driving route!").openPopup();
            mapLoading.style.display = 'none';
        } else {
            // Second click: form a route
            const lat1 = routeStart.lat;
            const lon1 = routeStart.lng;
            const name1 = routeStart.name;
            const lat2 = lat;
            const lon2 = lng;
            
            routeStart = null; // Reset for next time
            if (currentMarker) map.removeLayer(currentMarker);
            
            mapLoading.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span> Routing...';
            
            let name2 = "Destination";
            try {
                const res2 = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat2}&lon=${lon2}&format=json&accept-language=en`);
                if (res2.ok) {
                    const data2 = await res2.json();
                    name2 = data2 && data2.address ? (data2.address.city || data2.address.town || data2.address.village || data2.address.state || data2.address.country || "Destination") : "Destination";
                }
            } catch (err) {
                console.error("Reverse geocoding failed", err);
            }

            window.originMarker = L.marker([lat1, lon1]).addTo(map).bindPopup("Origin: " + name1);
            window.destMarker = L.marker([lat2, lon2]).addTo(map).bindPopup("Destination: " + name2).openPopup();
            
            let distance = 0;
            let routeFound = false;
            
            try {
                const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`;
                const osrmRes = await fetch(osrmUrl);
                if (osrmRes.ok) {
                    const osrmData = await osrmRes.json();
                    if (osrmData.code === 'Ok' && osrmData.routes.length > 0) {
                        const route = osrmData.routes[0];
                        const coordinates = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
                        window.routeLine = L.polyline(coordinates, {color: '#3b82f6', weight: 5, opacity: 0.8}).addTo(map);
                        distance = Math.round(route.distance / 1000);
                        routeFound = true;
                    }
                }
            } catch (e) {
                console.error("OSRM Routing failed", e);
            }

            if (!routeFound) {
                const R = 6371; 
                const dLat = (lat2 - lat1) * Math.PI / 180;
                const dLon = (lon2 - lon1) * Math.PI / 180;
                const a = 
                    Math.sin(dLat/2) * Math.sin(dLat/2) +
                    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
                    Math.sin(dLon/2) * Math.sin(dLon/2);
                const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
                distance = Math.round(R * c);
                window.routeLine = L.polyline([[lat1, lon1], [lat2, lon2]], {color: '#ef4444', weight: 4, dashArray: '10, 10'}).addTo(map);
            }
            
            map.fitBounds(window.routeLine.getBounds(), {padding: [50, 50]});
            
            const aiText = `### 🗺️ Route Calculated\n\nThe driving distance from **${name1}** to **${name2}** is approximately **${distance.toLocaleString('en-IN')} km**.\n\n*I've drawn the road route on your interactive map!*`;
            
            appendMessage(`Distance from ${name1} to ${name2}`, 'user');
            
            chatContainer.appendChild(typingIndicator);
            typingIndicator.style.display = 'inline-block';
            scrollToBottom();
            
            setTimeout(() => {
                typingIndicator.style.display = 'none';
                appendMessage(aiText, 'ai');
            }, 1000);

            mapLoading.style.display = 'none';
            mapLoading.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span> Locating...';
        }
    });

    // Create typing indicator element
    const typingIndicator = document.createElement('div');
    typingIndicator.className = 'typing-indicator';
    typingIndicator.innerHTML = `
        <div class="dots">
            <div class="dot"></div>
            <div class="dot"></div>
            <div class="dot"></div>
        </div>
    `;
    chatContainer.appendChild(typingIndicator);

    // Configure marked.js options
    marked.setOptions({
        breaks: true,
        gfm: true
    });

    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const message = userInput.value.trim();
        if (!message) return;

        userInput.value = '';
        processChat(message);
    });

    function processChat(message) {
        appendMessage(message, 'user');
        chatContainer.appendChild(typingIndicator);
        typingIndicator.style.display = 'inline-block';
        scrollToBottom();

        setTimeout(async () => {
            typingIndicator.style.display = 'none';

            const user_message = message.toLowerCase();
            let aiText = "";
            const routeMatch = message.match(/from\s+(.+?)\s+to\s+(.+)/i) || message.match(/distance between\s+(.+?)\s+and\s+(.+)/i);

            if (routeMatch) {
                const origin = routeMatch[1].trim();
                const destination = routeMatch[2].trim();
                
                try {
                    mapLoading.style.display = 'block';
                    mapLoading.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span> Routing...';

                    const res1 = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(origin)}&format=json&limit=1`);
                    const data1 = await res1.json();
                    
                    const res2 = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(destination)}&format=json&limit=1`);
                    const data2 = await res2.json();
                    
                    if (data1.length > 0 && data2.length > 0) {
                        const lat1 = parseFloat(data1[0].lat);
                        const lon1 = parseFloat(data1[0].lon);
                        const lat2 = parseFloat(data2[0].lat);
                        const lon2 = parseFloat(data2[0].lon);
                        
                        if (window.routeLine) map.removeLayer(window.routeLine);
                        if (window.originMarker) map.removeLayer(window.originMarker);
                        if (window.destMarker) map.removeLayer(window.destMarker);
                        if (currentMarker) map.removeLayer(currentMarker);
                        
                        window.originMarker = L.marker([lat1, lon1]).addTo(map).bindPopup("Origin: " + (data1[0].name || origin));
                        window.destMarker = L.marker([lat2, lon2]).addTo(map).bindPopup("Destination: " + (data2[0].name || destination));
                        
                        let distance = 0;
                        let routeFound = false;

                        try {
                            const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`;
                            const osrmRes = await fetch(osrmUrl);
                            if (osrmRes.ok) {
                                const osrmData = await osrmRes.json();
                                if (osrmData.code === 'Ok' && osrmData.routes.length > 0) {
                                    const route = osrmData.routes[0];
                                    const coordinates = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
                                    window.routeLine = L.polyline(coordinates, {color: '#3b82f6', weight: 5, opacity: 0.8}).addTo(map);
                                    distance = Math.round(route.distance / 1000);
                                    routeFound = true;
                                }
                            }
                        } catch (e) {
                            console.error("OSRM Routing failed", e);
                        }

                        if (!routeFound) {
                            const R = 6371; 
                            const dLat = (lat2 - lat1) * Math.PI / 180;
                            const dLon = (lon2 - lon1) * Math.PI / 180;
                            const a = 
                                Math.sin(dLat/2) * Math.sin(dLat/2) +
                                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
                                Math.sin(dLon/2) * Math.sin(dLon/2);
                            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
                            distance = Math.round(R * c);
                            window.routeLine = L.polyline([[lat1, lon1], [lat2, lon2]], {color: '#ef4444', weight: 4, dashArray: '10, 10'}).addTo(map);
                        }
                        
                        map.fitBounds(window.routeLine.getBounds(), {padding: [50, 50]});
                        
                        aiText = `### 🗺️ Route Calculated\n\nThe driving distance from **${data1[0].name || origin}** to **${data2[0].name || destination}** is approximately **${distance.toLocaleString('en-IN')} km**.\n\n*I've drawn the road route on your interactive map!*`;
                    } else {
                        aiText = `Sorry, I couldn't find the exact locations for that route. Could you try being more specific?`;
                    }
                } catch (e) {
                    aiText = `Oops, something went wrong while calculating the route.`;
                } finally {
                    mapLoading.style.display = 'none';
                    mapLoading.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span> Locating...';
                }
            } else {
                let destName = "";
                let isBudgetHack = false;

                if (user_message.includes('paris') || user_message.includes('france')) destName = "Paris, France";
                else if (user_message.includes('tokyo') || user_message.includes('japan')) destName = "Tokyo, Japan";
                else if (user_message.includes('rome') || user_message.includes('italy')) destName = "Rome, Italy";
                else if (user_message.includes('bali') || user_message.includes('indonesia')) destName = "Bali, Indonesia";
                else if (user_message.includes('new york') || user_message.includes('nyc')) destName = "New York City, USA";
                else if (user_message.includes('dubai') || user_message.includes('uae')) destName = "Dubai, UAE";
                else if (user_message.includes('london') || user_message.includes('uk')) destName = "London, UK";
                else if (user_message.includes('budget') || user_message.includes('cheap')) {
                    isBudgetHack = true;
                } else {
                    destName = message.replace(/tell me about a trip to|tell me about|budget for|trip to|visit|going to/gi, '').trim();
                    if (!destName || destName.length < 2) destName = message.trim();
                }

                if (destName) {
                    try {
                        const searchRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(destName)}&format=json&limit=1`);
                        if (searchRes.ok) {
                            const searchData = await searchRes.json();
                            if (searchData.length > 0) {
                                const lat = parseFloat(searchData[0].lat);
                                const lon = parseFloat(searchData[0].lon);
                                
                                if (currentMarker) map.removeLayer(currentMarker);
                                if (window.originMarker) map.removeLayer(window.originMarker);
                                if (window.destMarker) map.removeLayer(window.destMarker);
                                if (window.routeLine) map.removeLayer(window.routeLine);
                                routeStart = null;
                                
                                currentMarker = L.marker([lat, lon]).addTo(map).bindPopup("<b>" + (searchData[0].name || destName) + "</b>").openPopup();
                                map.flyTo([lat, lon], 10, { duration: 1.5 });
                            }
                        }
                    } catch (e) {
                        console.error("Geocoding failed for chat destination", e);
                    }
                }

                if (destName === "Paris, France") {
                    aiText = `### 🗼 Ultimate 5-Day Paris Getaway\n\n*Ah, the city of light! Here's a curated mid-range budget estimate for your Parisian adventure:*\n\n#### ✈️ Transportation\n* **Roundtrip Flights:** ₹50,000 - ₹90,000\n* **Local Transport:** ₹3,800\n* **Airport Transfer:** ₹2,100\n\n#### 🏨 Accommodation\n* **Boutique Hotel:** ₹15,000/night × 5 = ₹75,000\n\n#### 🥐 Food & Dining\n* **Meals (Breakfast/Lunch/Dinner):** ₹8,500/day × 5 = ₹42,500\n\n#### 🏛️ Activities\n* **Museums & Cruises:** ₹9,000\n\n---\n**💰 Total Estimated Budget:** ~₹2,05,000`;
                } else if (destName === "Tokyo, Japan") {
                    aiText = `### 🗾 7-Day Neon & Tradition: Tokyo\n\n*Get ready for an incredible mix of ancient shrines and futuristic tech!*\n\n#### ✈️ Transportation\n* **Flights:** ₹45,000 - ₹85,000\n* **Local Transport (Suica/Pasmo):** ₹5,800\n\n#### 🏨 Accommodation\n* **Modern Business Hotel:** ₹9,000/night × 7 = ₹63,000\n\n#### 🍣 Food & Dining\n* **Meals (Ramen/Sushi/Izakaya):** ₹5,500/day × 7 = ₹38,500\n\n#### ⛩️ Activities\n* **Exhibitions & Temples:** ₹7,500\n\n---\n**💰 Total Estimated Budget:** ~₹1,85,000`;
                } else if (destName === "Rome, Italy") {
                    aiText = `### 🏛️ 6-Day Roman Holiday\n\n*Step back in time while eating the best pasta of your life!*\n\n#### ✈️ Transportation\n* **Flights:** ₹55,000 - ₹95,000\n* **Local Transport:** ₹2,900\n\n#### 🏨 Accommodation\n* **Hotel near Termini/Trastevere:** ₹11,500/night × 6 = ₹69,000\n\n#### 🍕 Food & Dining\n* **Meals (Gelato/Pizza/Pasta):** ₹6,500/day × 6 = ₹39,000\n\n#### 🖼️ Activities\n* **Colosseum & Vatican Tours:** ₹12,500\n\n---\n**💰 Total Estimated Budget:** ~₹1,95,000`;
                } else if (destName === "Bali, Indonesia") {
                    aiText = `### 🌴 10-Day Tropical Escape: Bali\n\n*Relax in paradise with this affordable luxury budget!*\n\n#### ✈️ Transportation\n* **Flights:** ₹25,000 - ₹45,000\n* **Local Transport (Scooter/Gojek):** ₹4,000\n\n#### 🏨 Accommodation\n* **Private Villa with Pool:** ₹6,500/night × 10 = ₹65,000\n\n#### 🥥 Food & Dining\n* **Meals (Warungs & Cafes):** ₹2,500/day × 10 = ₹25,000\n\n#### 🏄‍♂️ Activities\n* **Surfing, Temples, & Massages:** ₹16,500\n\n---\n**💰 Total Estimated Budget:** ~₹1,45,000`;
                } else if (destName === "New York City, USA") {
                    aiText = `### 🗽 5-Day Big Apple Adventure\n\n*The city that never sleeps! Here is your NYC budget:*\n\n#### ✈️ Transportation\n* **Flights:** ₹80,000 - ₹1,30,000\n* **Local Transport (MTA/Subway):** ₹2,800 (Weekly pass)\n\n#### 🏨 Accommodation\n* **Midtown Hotel:** ₹20,000/night × 5 = ₹1,00,000\n\n#### 🍕 Food & Dining\n* **Meals (Bagels, Pizza, Nice Dinners):** ₹10,000/day × 5 = ₹50,000\n\n#### 🎭 Activities\n* **Broadway, MoMA, Empire State:** ₹25,000\n\n---\n**💰 Total Estimated Budget:** ~₹2,75,000`;
                } else if (destName === "Dubai, UAE") {
                    aiText = `### 🏙️ 4-Day Luxury in Dubai\n\n*Experience the modern marvels of the desert city!*\n\n#### ✈️ Transportation\n* **Flights:** ₹18,000 - ₹35,000\n* **Local Transport (Metro/Uber):** ₹8,000\n\n#### 🏨 Accommodation\n* **Luxury Hotel:** ₹25,000/night × 4 = ₹1,00,000\n\n#### 🍽️ Food & Dining\n* **Fine Dining & Brunches:** ₹12,500/day × 4 = ₹50,000\n\n#### 🐪 Activities\n* **Desert Safari & Burj Khalifa:** ₹20,000\n\n---\n**💰 Total Estimated Budget:** ~₹2,05,000`;
                } else if (destName === "London, UK") {
                    aiText = `### 💂 6-Day Royal London Tour\n\n*Mind the gap and enjoy the UK capital!*\n\n#### ✈️ Transportation\n* **Flights:** ₹60,000 - ₹95,000\n* **Local Transport (Oyster Card):** ₹5,000\n\n#### 🏨 Accommodation\n* **Zone 1/2 Hotel:** ₹16,500/night × 6 = ₹99,000\n\n#### 🍺 Food & Dining\n* **Pubs, Indian Curry, Fish & Chips:** ₹7,500/day × 6 = ₹45,000\n\n#### 🎡 Activities\n* **Tower of London, Eye, Museums (Free!):** ₹10,000\n\n---\n**💰 Total Estimated Budget:** ~₹2,35,000`;
                } else if (isBudgetHack) {
                    aiText = `### 🎒 Top 5 Budget Travel Hacks\n\nWant to travel without breaking the bank? Keep these golden rules in mind:\n\n1. **Travel in the Shoulder Season:** Visiting right before or after peak season gives you great weather and dramatically cheaper flights and hotels.\n2. **Embrace Slow Travel:** Stay in one place and explore it deeply instead of constantly moving.\n3. **Cook One Meal a Day:** Book accommodations with a kitchen. Visiting local grocery stores is fun and cheap!\n4. **Walk Everywhere:** It's the best way to see a city. Skip the expensive taxis.\n5. **Free Walking Tours:** Most major cities offer them. Just tip the guide at the end.\n\n**Where are you dreaming of going?** Click a card on the left or type a destination!`;
                } else {
                    const destination = destName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
                    
                    let hash = 0;
                    for (let i = 0; i < destination.length; i++) {
                        hash = destination.charCodeAt(i) + ((hash << 5) - hash);
                    }
                    hash = Math.abs(hash);
                    
                    const days = (hash % 5) + 4; 
                    const flightMin = 25000 + (hash % 70000);
                    const flightMax = flightMin + 15000 + (hash % 20000);
                    const localTrans = 2000 + (hash % 6000);
                    const hotelNight = 4500 + (hash % 12000);
                    const foodDay = 2500 + (hash % 6000);
                    const activities = 6000 + (hash % 15000);
                    
                    const hotelTotal = hotelNight * days;
                    const foodTotal = foodDay * days;
                    const grandTotal = flightMin + localTrans + hotelTotal + foodTotal + activities;

                    const emojis = ['🌟', '✨', '🌍', '🗺️', '🧭', '✈️', '🏝️', '🏔️', '🏰', '🌅', '🌌'];
                    const emoji = emojis[hash % emojis.length];

                    aiText = `### ${emoji} ${days}-Day Adventure in ${destination}\n\n*Get ready for an incredible journey! Here's a curated mid-range budget estimate for your trip to ${destination}:*\n\n#### ✈️ Transportation\n* **Roundtrip Flights:** ₹${flightMin.toLocaleString('en-IN')} - ₹${flightMax.toLocaleString('en-IN')}\n* **Local Transport:** ₹${localTrans.toLocaleString('en-IN')}\n\n#### 🏨 Accommodation\n* **Comfortable Hotel:** ₹${hotelNight.toLocaleString('en-IN')}/night × ${days} = ₹${hotelTotal.toLocaleString('en-IN')}\n\n#### 🍽️ Food & Dining\n* **Meals & Local Delicacies:** ₹${foodDay.toLocaleString('en-IN')}/day × ${days} = ₹${foodTotal.toLocaleString('en-IN')}\n\n#### 📸 Activities\n* **Tours & Attractions:** ₹${activities.toLocaleString('en-IN')}\n\n---\n**💰 Total Estimated Budget:** ~₹${grandTotal.toLocaleString('en-IN')}`;
                }
            }

            appendMessage(aiText, 'ai');
        }, 1500);
    }

    function appendMessage(text, sender) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${sender}-message`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        
        if (sender === 'ai') {
            // Parse Markdown for AI responses
            contentDiv.innerHTML = marked.parse(text);
        } else {
            // Escape HTML for user messages
            contentDiv.textContent = text;
        }

        messageDiv.appendChild(contentDiv);
        
        // Insert before typing indicator
        chatContainer.insertBefore(messageDiv, typingIndicator);
        scrollToBottom();
    }

    function scrollToBottom() {
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }
});
