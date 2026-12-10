
        // --- INITIAL DEFAULT STATE ---
        const DEFAULT_BRANDS = [
            { id: 'b1', name: 'Marlboro Advance Compact', bought: 0, buyPrice: 15, sellPrice: 18, sold: 0 },
            { id: 'b2', name: 'Crush', bought: 0, buyPrice: 15, sellPrice: 18, sold: 0 },
            { id: 'b3', name: 'Indie Mint', bought: 0, buyPrice: 14, sellPrice: 17, sold: 0 },
            { id: 'b4', name: 'Gold Flake', bought: 0, buyPrice: 14, sellPrice: 17, sold: 0 }
        ];

        const app = document.getElementById('ledger-app');
        const login = document.getElementById('ledger-login');
        const form = document.getElementById('ledger-login-form');
        const keyInput = document.getElementById('ledger-key');
        const loginStatus = document.getElementById('ledger-login-status');
        const syncStatus = document.getElementById('ledger-sync');
        const dateFormatter = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata', year:'numeric',month:'2-digit',day:'2-digit'
        });
        const today = () => dateFormatter.format(new Date());
        const timeLabel = () => new Date().toLocaleTimeString('en-IN', {
            timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'
        });
        const dateLabel = date => new Date(date+'T12:00:00+05:30').toLocaleDateString('en-IN', {
            timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',year:'numeric'
        });
        const emptyLedger = () => ({
            brands:structuredClone(DEFAULT_BRANDS), customers:[], logs:[], history:[],
            settledCashToday:0, shiftDate:today()
        });
        let key = sessionStorage.getItem('mysa-staff') || '';
        let state, saved, revision = null;

        async function ledgerRequest(body) {
            const response = await fetch('/api/staff/ledger', {
                method:body?'POST':'GET', cache:'no-store',
                headers:{'X-Mysa-Staff-Key':key,'Content-Type':'application/json'},
                body:body?JSON.stringify(body):undefined
            });
            const data = await response.json();
            if (!response.ok) throw Object.assign(new Error(data.error), {status:response.status});
            return data;
        }

        function loadSnapshot(data) {
            revision = data.revision;
            saved = data.ledger || {...emptyLedger(), customers:data.regulars || []};
            restoreSnapshot();
        }

        function restoreSnapshot() {
            const selection = state?.selectedBrandId;
            state = {
                ...structuredClone(saved), currentView:state?.currentView || 'today',
                trendPeriod:state?.trendPeriod || 'week'
            };
            state.selectedBrandId = state.brands.find(brand=>brand.id===selection)?.id || state.brands[0]?.id;
            document.getElementById('currentDate').textContent = 'Shift · '+dateLabel(state.shiftDate);
        }

        async function initApp() {
            if (!key) return;
            const button = form.querySelector('button');
            button.disabled = true;
            try {
                loadSnapshot(await ledgerRequest());
                sessionStorage.setItem('mysa-staff',key);
                keyInput.value = '';
                login.hidden = true;
                app.hidden = false;
                syncStatus.textContent = 'Ledger synced';
                renderAll();
            } catch (error) {
                if (error.status === 401) sessionStorage.removeItem('mysa-staff');
                loginStatus.textContent = error.message;
            } finally {
                button.disabled = false;
            }
        }

        async function saveState() {
            const {brands,customers,logs,history,settledCashToday,shiftDate} = state;
            app.inert = true;
            syncStatus.textContent = 'Saving…';
            try {
                const result = await ledgerRequest({revision,ledger:{brands,customers,logs,history,settledCashToday,shiftDate}});
                revision = result.revision;
                saved = structuredClone({brands,customers,logs,history,settledCashToday,shiftDate});
                syncStatus.textContent = 'Ledger synced';
                document.getElementById('currentDate').textContent = 'Shift · '+dateLabel(shiftDate);
                return true;
            } catch (error) {
                restoreSnapshot();
                if (error.status === 409) {
                    try { loadSnapshot(await ledgerRequest()); }
                    catch { location.reload(); }
                }
                renderAll();
                syncStatus.textContent = error.status===409
                    ? 'Another device saved changes. Review the ledger and retry.'
                    : 'Save could not be confirmed. Refresh before retrying.';
                if (error.status!==409) {
                    app.inert = true;
                    // A timed-out save can still have been committed. Reload before making more edits.
                    document.getElementById('ledger-login-status').textContent = syncStatus.textContent;
                    login.hidden = false;
                    app.hidden = true;
                }
                return false;
            } finally {
                app.inert = false;
            }
        }

        form.onsubmit = event => {
            event.preventDefault();
            key = keyInput.value.trim();
            initApp();
        };
        document.getElementById('ledger-signout').onclick = () => {
            sessionStorage.removeItem('mysa-staff');
            location.reload();
        };

        // --- VIEW NAVIGATION ---
        function switchView(viewName) {
            state.currentView = viewName;
            const todayEl = document.getElementById('todayView');
            const trendsEl = document.getElementById('trendsView');
            const btnToday = document.getElementById('navTodayBtn');
            const btnTrends = document.getElementById('navTrendsBtn');

            if (viewName === 'today') {
                todayEl.classList.remove('hidden');
                trendsEl.classList.add('hidden');
                btnToday.className = "px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-[#E6B86A] text-[#1B362D] shadow-xs transition flex items-center space-x-1.5";
                btnTrends.className = "px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold text-[#B8CEC3] hover:text-white transition flex items-center space-x-1.5";
            } else {
                todayEl.classList.add('hidden');
                trendsEl.classList.remove('hidden');
                btnTrends.className = "px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-[#E6B86A] text-[#1B362D] shadow-xs transition flex items-center space-x-1.5";
                btnToday.className = "px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold text-[#B8CEC3] hover:text-white transition flex items-center space-x-1.5";
                renderTrendsDashboard();
            }

        }

        // --- RENDERING FUNCTIONS ---
        function renderAll() {
            renderInventoryTable();
            renderSaleBrandSelector();
            renderCustomerDropdown();
            updateSalePreview();
            renderCustomerTabs();
            renderActivityLog();
            updateKPIs();
            if (state.currentView === 'trends') {
                renderTrendsDashboard();
            }

        }

        function getBrandEmoji(name) {
            const lower = name.toLowerCase();
            if (lower.includes('mint') || lower.includes('crush')) return '🌿';
            if (lower.includes('gold')) return '✨';
            if (lower.includes('marlboro')) return '🏔️';
            return '🚬';
        }

        function renderInventoryTable() {
            const tbody = document.getElementById('inventoryTableBody');
            tbody.innerHTML = state.brands.map(brand => {
                const left = brand.bought - brand.sold;
                const lowStockClass = left <= 5 
                    ? 'text-[#9A3412] bg-[#FFEDD5] border-[#FDBA74] font-bold' 
                    : 'text-[#1B362D] bg-[#DCECE4] border-[#B2D3C2] font-bold';
                const emoji = getBrandEmoji(brand.name);

                return `
                    <tr class="dyslexic-row transition">
                        <td class="py-4 px-5">
                            <div class="flex items-center space-x-2.5">
                                <span class="text-lg shrink-0" aria-hidden="true">${emoji}</span>
                                <div>
                                    <div class="font-bold text-[#1B362D] text-base leading-snug">${escapeHTML(brand.name)}</div>
                                    <div class="text-xs text-[#546E64] font-medium mt-0.5">Sold today: <span class="num-font font-bold">${brand.sold}</span></div>
                                </div>
                            </div>
                        </td>
                        <td class="py-3.5 px-3 text-center">
                            <input type="number" min="0" value="${brand.bought}" aria-label="Morning quantity for ${escapeHTML(brand.name)}"
                                onchange="updateBrandField('${brand.id}', 'bought', this.value)"
                                class="w-20 text-center py-2 px-2 bg-white border-2 border-[#D4CBBF] rounded-xl num-font text-base font-bold text-[#1B362D] focus:border-[#1B362D] focus:outline-none">
                        </td>
                        <td class="py-3.5 px-3 text-center">
                            <input type="number" min="0" step="0.5" value="${brand.buyPrice}" aria-label="Buying price for ${escapeHTML(brand.name)}"
                                onchange="updateBrandField('${brand.id}', 'buyPrice', this.value)"
                                class="w-20 text-center py-2 px-2 bg-white border-2 border-[#D4CBBF] rounded-xl num-font text-base font-medium text-[#546E64] focus:border-[#1B362D] focus:outline-none">
                        </td>
                        <td class="py-3.5 px-3 text-center">
                            <input type="number" min="0" step="0.5" value="${brand.sellPrice}" aria-label="Selling price for ${escapeHTML(brand.name)}"
                                onchange="updateBrandField('${brand.id}', 'sellPrice', this.value)"
                                class="w-20 text-center py-2 px-2 bg-[#FEF9EC] border-2 border-[#E6C273] rounded-xl num-font text-base font-bold text-[#78350F] focus:border-[#1B362D] focus:outline-none">
                        </td>
                        <td class="py-4 px-5 text-right">
                            <span class="inline-block px-3 py-1.5 rounded-xl text-sm num-font border ${lowStockClass}">
                                ${left}
                            </span>
                        </td>
                    </tr>
                `;
            }).join('');
        }

        function renderSaleBrandSelector() {
            const container = document.getElementById('saleBrandSelector');
            container.innerHTML = state.brands.map(brand => {
                const isSelected = brand.id === state.selectedBrandId;
                const left = brand.bought - brand.sold;
                const emoji = getBrandEmoji(brand.name);
                return `
                    <button type="button" onclick="selectSaleBrand('${brand.id}')" 
                        class="p-3 rounded-2xl border-2 text-left transition flex flex-col justify-between ${
                            isSelected 
                            ? 'border-[#1B362D] bg-[#E6F0EC] shadow-xs' 
                            : 'border-[#E6DFD3] bg-[#FFFDF9] hover:border-[#B8CEC3]'
                        }">
                        <span class="font-bold text-xs sm:text-sm text-[#1B362D] leading-snug">${emoji} ${escapeHTML(brand.name)}</span>
                        <div class="flex items-center justify-between mt-2 pt-1.5 border-t border-[#1B362D]/10">
                            <span class="text-sm font-bold num-font text-[#1B362D]">₹${brand.sellPrice}</span>
                            <span class="text-xs font-medium text-[#546E64]">${left} left</span>
                        </div>
                    </button>
                `;
            }).join('');
        }

        function renderCustomerDropdown() {
            const select = document.getElementById('saleCustomerSelect');
            const currentVal = select.value;
            
            let optionsHTML = `<option value="walkin">🚶 Walk-in Guest (Cash)</option>`;
            optionsHTML += `<optgroup label="Mysa Regulars (Open Tabs)">`;
            state.customers.forEach(c => {
                const balText = c.balance > 0 ? ` — Tab: ₹${c.balance}` : '';
                optionsHTML += `<option value="${c.id}">${escapeHTML(c.name)}${balText}</option>`;
            });
            optionsHTML += `</optgroup>`;
            optionsHTML += `<option value="new_customer">➕ Type New Friend's Name...</option>`;

            select.innerHTML = optionsHTML;
            if (currentVal && [...select.options].some(o => o.value === currentVal)) {
                select.value = currentVal;
            } else {
                select.value = 'walkin';
            }
            handleCustomerSelectChange();
        }

        function renderCustomerTabs() {
            const container = document.getElementById('customerTabsContainer');
            const filterText = document.getElementById('tabSearchInput').value.toLowerCase().trim();

            const sortedCustomers = [...state.customers]
                .filter(c => c.name.toLowerCase().includes(filterText))
                .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));

            if (sortedCustomers.length === 0) {
                container.innerHTML = `
                    <div class="text-center py-8 text-[#546E64] text-sm font-medium">
                        No matching friend found.
                    </div>
                `;
                return;
            }

            const activeBrand = state.brands.find(b => b.id === state.selectedBrandId) || state.brands[0];

            container.innerHTML = sortedCustomers.map(customer => {
                const hasBalance = customer.balance > 0;
                
                const itemSummary = {};
                customer.items.forEach(item => {
                    itemSummary[item.brandName] = (itemSummary[item.brandName] || 0) + item.qty;
                });
                const summaryBadges = Object.entries(itemSummary)
                    .map(([bName, qty]) => `<span class="inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-semibold bg-[#F4EFE6] text-[#1B362D] border border-[#E6DFD3]">${qty}× ${escapeHTML(bName)}</span>`)
                    .join(' ');

                return `
                    <div class="bg-[#FFFDF9] p-4 rounded-2xl border-2 ${hasBalance ? 'border-[#E8B89A] bg-[#FFFBF8]' : 'border-[#E6DFD3]'} transition">
                        <div class="flex items-center justify-between gap-2">
                            <div class="flex items-center space-x-3 min-w-0">
                                <div class="w-10 h-10 rounded-2xl ${hasBalance ? 'bg-[#FFEDD5] text-[#9A3412]' : 'bg-[#E6F0EC] text-[#1B362D]'} font-bold text-base flex items-center justify-center shrink-0">
                                    ${escapeHTML(customer.name.charAt(0).toUpperCase())}
                                </div>
                                <div class="truncate">
                                    <h3 class="font-bold text-base text-[#1B362D] truncate">${escapeHTML(customer.name)}</h3>
                                    <p class="text-xs font-medium ${hasBalance ? 'text-[#B45309]' : 'text-[#546E64]'}">${hasBalance ? 'Tab Open' : 'All Clear ✨'}</p>
                                </div>
                            </div>

                            <div class="text-right shrink-0">
                                <div class="text-lg font-bold num-font ${hasBalance ? 'text-[#B45309]' : 'text-[#8DA899]'}">
                                    ₹${customer.balance}
                                </div>
                            </div>
                        </div>

                        ${summaryBadges ? `<div class="mt-3 flex flex-wrap gap-1.5">${summaryBadges}</div>` : ''}

                        <div class="mt-3.5 pt-3 border-t border-[#EFE9DD] flex items-center justify-between gap-2">
                            <button onclick="quickAddOneToCustomer('${customer.id}')" 
                                class="flex-1 py-2 px-3 bg-[#F4EFE6] hover:bg-[#E6F0EC] text-[#1B362D] border border-[#DCD3C4] rounded-xl text-xs font-bold flex items-center justify-center space-x-1 transition">
                                <span aria-hidden="true" class="w-4 h-4">+</span>
                                <span>1 ${activeBrand ? escapeHTML(activeBrand.name.split(' ')[0]) : 'Stick'} (₹${activeBrand ? activeBrand.sellPrice : 0})</span>
                            </button>

                            ${hasBalance ? `
                                <button onclick="settleCustomerTab('${customer.id}')" 
                                    class="py-2 px-3.5 bg-[#2E7D5B] hover:bg-[#25664A] text-white rounded-xl text-xs font-bold flex items-center space-x-1 transition shadow-xs">
                                    <span aria-hidden="true" class="w-4 h-4">✓</span>
                                    <span>Settle</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('');

        }

        function renderActivityLog() {
            const container = document.getElementById('activityLogList');
            document.getElementById('logCountBadge').textContent = `${state.logs.length} entries`;

            if (state.logs.length === 0) {
                container.innerHTML = `
                    <div class="p-8 text-center text-[#546E64] text-sm font-medium">
                        No smokes logged yet today. Pick a cigarette above to get started! ☕
                    </div>
                `;
                return;
            }

            container.innerHTML = state.logs.map(log => {
                const isTab = log.type === 'tab';
                const isSettlement = log.type === 'settlement';

                let badgeHTML = '';
                if (isSettlement) {
                    badgeHTML = `<span class="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#DCECE4] text-[#1B362D]">Tab Paid</span>`;
                } else if (isTab) {
                    badgeHTML = `<span class="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#FEF3C7] text-[#92400E]">On Tab</span>`;
                } else {
                    badgeHTML = `<span class="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#E0F2FE] text-[#075985]">Cash</span>`;
                }

                return `
                    <div class="px-5 py-3.5 flex items-center justify-between hover:bg-[#F4EFE6]/60 transition text-sm">
                        <div class="flex items-center space-x-3 min-w-0">
                            <span class="text-xs text-[#546E64] num-font shrink-0">${escapeHTML(log.time)}</span>
                            <div class="truncate">
                                <span class="font-bold text-[#1B362D]">${escapeHTML(log.customerName)}</span>
                                <span class="text-[#8DA899] mx-1">•</span>
                                <span class="text-[#3C564C] font-medium">${escapeHTML(log.description)}</span>
                            </div>
                        </div>
                        <div class="flex items-center space-x-2.5 shrink-0 ml-2">
                            ${badgeHTML}
                            <span class="font-bold num-font text-[#1B362D]">₹${log.amount}</span>
                            ${!isSettlement ? `
                                <button onclick="undoLogEntry('${log.id}')" class="text-[#8DA899] hover:text-[#B45309] p-1 transition" title="Undo entry">
                                    <span aria-hidden="true" class="w-4 h-4">↶</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }

        function getTodayMetrics() {
            let totalRevenue = 0;
            let totalSticksSold = 0;
            let totalCostOfSold = 0;
            let totalMorningOutlay = 0;
            let unsoldStockCostValue = 0;

            state.brands.forEach(b => {
                totalSticksSold += b.sold;
                totalMorningOutlay += b.bought * b.buyPrice;
                const left = Math.max(0, b.bought - b.sold);
                unsoldStockCostValue += left * b.buyPrice;
            });

            for (const log of state.logs) {
                if (log.type === 'settlement') continue;
                totalRevenue += log.amount;
                totalCostOfSold += log.cost;
            }
            const netProfit = totalRevenue - totalCostOfSold;
            // Cash flow basis: Total sales minus full morning stock purchase
            const cashFlowNet = totalRevenue - totalMorningOutlay;

            return {
                totalRevenue,
                totalSticksSold,
                totalCostOfSold,
                totalMorningOutlay,
                unsoldStockCostValue,
                netProfit,
                cashFlowNet
            };
        }

        function updateKPIs() {
            const m = getTodayMetrics();

            let totalPendingTabs = 0;
            let activeTabsCount = 0;
            state.customers.forEach(c => {
                if (c.balance > 0) {
                    totalPendingTabs += c.balance;
                    activeTabsCount++;
                }
            });

            let walkInCashToday = 0;
            state.logs.forEach(l => {
                if (l.type === 'cash') walkInCashToday += l.amount;
            });
            const totalCashToday = walkInCashToday + state.settledCashToday;

            document.getElementById('kpiRevenue').textContent = `₹${m.totalRevenue}`;
            document.getElementById('kpiSticksSold').textContent = `${m.totalSticksSold} sticks sold today`;

            // Net Profit / Loss KPI
            const profitEl = document.getElementById('kpiProfit');
            const profitLabel = document.getElementById('kpiProfitLabel');
            if (m.netProfit >= 0) {
                profitLabel.textContent = "Today's Profit";
                profitEl.textContent = `+₹${m.netProfit}`;
                profitEl.className = "text-2xl sm:text-3xl font-bold text-[#1E6B4B] num-font";
            } else {
                profitLabel.textContent = "Today's Loss";
                profitEl.textContent = `-₹${Math.abs(m.netProfit)}`;
                profitEl.className = "text-2xl sm:text-3xl font-bold text-[#C2410C] num-font";
            }
            document.getElementById('kpiCost').textContent = `Morning Stock Outlay: ₹${m.totalMorningOutlay}`;

            document.getElementById('kpiCash').textContent = `₹${totalCashToday}`;
            document.getElementById('kpiPending').textContent = `₹${totalPendingTabs}`;
            document.getElementById('kpiActiveTabs').textContent = `${activeTabsCount} ${activeTabsCount === 1 ? 'friend' : 'friends'} on tab`;

            // Update Cozy Live Profit/Loss Banner
            updateProfitMoodBanner(m);
        }

        function updateProfitMoodBanner(m) {
            const emojiBox = document.getElementById('moodEmojiBox');
            const badge = document.getElementById('moodBadge');
            const headline = document.getElementById('moodHeadline');
            const subtext = document.getElementById('moodSubtext');

            if (m.totalSticksSold === 0) {
                emojiBox.textContent = '☕';
                badge.textContent = 'Status: Morning Prep';
                badge.className = 'px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#E6DFD3] text-[#1B362D]';
                headline.textContent = 'Ready for a cozy day at Mysa Café!';
                subtext.textContent = `Morning stock invested: ₹${m.totalMorningOutlay}. Log sales to track today's profit.`;
            } else if (m.netProfit > 0) {
                emojiBox.textContent = '🏔️';
                badge.textContent = `In Profit (+₹${m.netProfit})`;
                badge.className = 'px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCECE4] text-[#1E6B4B]';
                headline.textContent = `You're in profit by ₹${m.netProfit} on sticks sold so far!`;
                subtext.textContent = m.cashFlowNet >= 0 
                    ? `Bonus: You've already recovered your full ₹${m.totalMorningOutlay} morning stock cost!` 
                    : `₹${Math.abs(m.cashFlowNet)} more in sales to recover full morning stock outlay (₹${m.unsoldStockCostValue} stock still on shelf).`;
            } else if (m.netProfit === 0) {
                emojiBox.textContent = '⚖️';
                badge.textContent = 'Status: Break-Even (₹0)';
                badge.className = 'px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FEF3C7] text-[#92400E]';
                headline.textContent = "Breaking even right now — no profit, no loss.";
                subtext.textContent = `Check your selling prices vs buying prices in the table below.`;
            } else {
                emojiBox.textContent = '🌧️';
                badge.textContent = `In Loss (-₹${Math.abs(m.netProfit)})`;
                badge.className = 'px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FFEDD5] text-[#C2410C]';
                headline.textContent = `Heads up! Currently in a ₹${Math.abs(m.netProfit)} loss on sold sticks.`;
                subtext.textContent = `Your selling price is lower than your buying price on one or more brands.`;
            }
        }

        // --- END OF DAY MODAL ---
        function openEndOfDayModal() {
            const m = getTodayMetrics();
            const verdictBox = document.getElementById('eodVerdictBox');

            if (m.netProfit > 0) {
                verdictBox.className = "p-5 rounded-2xl border-2 border-[#A7D3BE] bg-[#EBF7F1] mb-5";
                verdictBox.innerHTML = `
                    <div class="flex items-center space-x-3">
                        <span class="text-3xl">🎉</span>
                        <div>
                            <div class="text-xs font-bold uppercase tracking-wider text-[#1E6B4B]">Today's Verdict: PROFIT</div>
                            <div class="text-2xl font-bold text-[#1B362D] num-font mt-0.5">+₹${m.netProfit} Net Profit</div>
                            <p class="text-xs text-[#3C564C] mt-1">Great job! Every stick sold today earned a healthy margin for Mysa Café.</p>
                        </div>
                    </div>
                `;
            } else if (m.netProfit < 0) {
                verdictBox.className = "p-5 rounded-2xl border-2 border-[#FDBA74] bg-[#FFF4ED] mb-5";
                verdictBox.innerHTML = `
                    <div class="flex items-center space-x-3">
                        <span class="text-3xl">📉</span>
                        <div>
                            <div class="text-xs font-bold uppercase tracking-wider text-[#C2410C]">Today's Verdict: LOSS</div>
                            <div class="text-2xl font-bold text-[#9A3412] num-font mt-0.5">-₹${Math.abs(m.netProfit)} Net Loss</div>
                            <p class="text-xs text-[#7C2D12] mt-1">Selling prices were below buying cost today. Adjust tomorrow's rates!</p>
                        </div>
                    </div>
                `;
            } else {
                verdictBox.className = "p-5 rounded-2xl border-2 border-[#E6DFD3] bg-[#F4EFE6] mb-5";
                verdictBox.innerHTML = `
                    <div class="flex items-center space-x-3">
                        <span class="text-3xl">☕</span>
                        <div>
                            <div class="text-xs font-bold uppercase tracking-wider text-[#546E64]">Today's Verdict: BREAK-EVEN</div>
                            <div class="text-2xl font-bold text-[#1B362D] num-font mt-0.5">₹0 Profit / Loss</div>
                            <p class="text-xs text-[#546E64] mt-1">No net gain or loss recorded for today.</p>
                        </div>
                    </div>
                `;
            }

            document.getElementById('eodSticks').textContent = `${m.totalSticksSold} sticks`;
            document.getElementById('eodRevenue').textContent = `₹${m.totalRevenue}`;
            document.getElementById('eodSoldCost').textContent = `₹${m.totalCostOfSold}`;
            document.getElementById('eodTotalBoughtCost').textContent = `₹${m.totalMorningOutlay}`;
            document.getElementById('eodUnsoldValue').textContent = `₹${m.unsoldStockCostValue}`;

            document.getElementById('endOfDayModal').classList.remove('hidden');
            document.getElementById('endOfDayModal').classList.add('flex');

        }

        async function executeNewDay() {
            if (!confirm('Close this shift and carry forward unpaid tabs and remaining stock?')) return;
            const m = getTodayMetrics();
            const isoDate = state.shiftDate;
            const label = dateLabel(isoDate);

            // Save today's summary into history if any sticks were sold
            if (m.totalSticksSold > 0) {
                const existingIdx = state.history.findIndex(h => h.date === isoDate);
                const record = {
                    date: isoDate,
                    label: label,
                    sticks: m.totalSticksSold,
                    revenue: m.totalRevenue,
                    cost: m.totalCostOfSold,
                    profit: m.netProfit,
                    isSample: false
                };
                if (existingIdx !== -1) {
                    // Add to today's existing closed batch
                    state.history[existingIdx].sticks += record.sticks;
                    state.history[existingIdx].revenue += record.revenue;
                    state.history[existingIdx].cost += record.cost;
                    state.history[existingIdx].profit += record.profit;
                } else {
                    state.history.push(record);
                }
            }

            // Reset sold counts for the new day
            state.brands.forEach(b => {
                b.bought = Math.max(0,b.bought-b.sold);
                b.sold = 0;
            });

            state.logs = [];
            state.settledCashToday = 0;

            state.shiftDate = today();

            if (!await saveState()) return;
            renderAll();
            closeModal('endOfDayModal');
            showToast('Shift saved. Unpaid tabs and remaining stock carried forward.');
        }

        // --- WEEKLY & MONTHLY DASHBOARD LOGIC ---
        function setTrendPeriod(period) {
            state.trendPeriod = period;
            const weekBtn = document.getElementById('periodWeekBtn');
            const monthBtn = document.getElementById('periodMonthBtn');

            if (period === 'week') {
                weekBtn.className = "px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#1B362D] text-[#FAF7F2] transition";
                monthBtn.className = "px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#546E64] hover:text-[#1B362D] transition";
            } else {
                monthBtn.className = "px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#1B362D] text-[#FAF7F2] transition";
                weekBtn.className = "px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#546E64] hover:text-[#1B362D] transition";
            }
            renderTrendsDashboard();
        }

        function renderTrendsDashboard() {
            const daysLimit = state.trendPeriod === 'week' ? 7 : 30;
            const m = getTodayMetrics();
            const todayIso = state.shiftDate;
            const todayLabel = todayIso === today() ? "Today" : dateLabel(todayIso);

            // Combine saved history + live today metrics
            let combined = [...state.history];
            if (m.totalSticksSold > 0) {
                const idx = combined.findIndex(h => h.date === todayIso);
                if (idx !== -1) {
                    combined[idx] = {
                        ...combined[idx],
                        label: todayLabel,
                        sticks: combined[idx].sticks + m.totalSticksSold,
                        revenue: combined[idx].revenue + m.totalRevenue,
                        cost: combined[idx].cost + m.totalCostOfSold,
                        profit: combined[idx].profit + m.netProfit
                    };
                } else {
                    combined.push({
                        date: todayIso,
                        label: todayLabel,
                        sticks: m.totalSticksSold,
                        revenue: m.totalRevenue,
                        cost: m.totalCostOfSold,
                        profit: m.netProfit
                    });
                }
            }

            // Sort chronologically
            combined.sort((a, b) => a.date.localeCompare(b.date));

            const pastDate = days => new Date(Date.parse(today()+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
            const currentStart = pastDate(daysLimit-1);
            const previousStart = pastDate(daysLimit*2-1);
            const recentSlice = combined.filter(entry => entry.date >= currentStart);
            const previousSlice = combined.filter(entry => entry.date >= previousStart && entry.date < currentStart);

            // Calculate totals for current period
            let totalRev = 0, totalProfit = 0, totalSticks = 0;
            let bestDay = null;

            recentSlice.forEach(d => {
                totalRev += d.revenue;
                totalProfit += d.profit;
                totalSticks += d.sticks;
                if (!bestDay || d.profit > bestDay.profit) {
                    bestDay = d;
                }
            });

            // Calculate previous period profit for growth comparison
            let prevProfit = 0;
            previousSlice.forEach(d => { prevProfit += d.profit; });

            const avgProfit = recentSlice.length > 0 ? Math.round(totalProfit / recentSlice.length) : 0;
            const margin = totalRev > 0 ? Math.round((totalProfit / totalRev) * 100) : 0;

            document.getElementById('trendTotalRev').textContent = `₹${totalRev}`;
            document.getElementById('trendTotalSticks').textContent = `${totalSticks} sticks sold across ${recentSlice.length} days`;
            
            const profitEl = document.getElementById('trendTotalProfit');
            profitEl.textContent = `${totalProfit >= 0 ? '+' : '-'}₹${Math.abs(totalProfit)}`;
            profitEl.className = `text-3xl font-bold num-font mt-2 ${totalProfit >= 0 ? 'text-[#1E6B4B]' : 'text-[#C2410C]'}`;
            document.getElementById('trendProfitMargin').textContent = `${margin}% net profit margin`;

            document.getElementById('trendAvgProfit').textContent = `₹${avgProfit}`;
            document.getElementById('trendBestDay').textContent = bestDay ? bestDay.label : '—';
            document.getElementById('trendBestDayVal').textContent = bestDay ? `+₹${bestDay.profit} profit` : '₹0 profit';

            // Render Growth Insight Banner ("Are we earning more or not?")
            const growthCard = document.getElementById('growthInsightCard');
            const periodTitle = state.trendPeriod === 'week' ? 'this week' : 'this month';
            const prevTitle = state.trendPeriod === 'week' ? 'last week' : 'previous period';

            if (previousSlice.length > 0 && prevProfit !== 0) {
                const diff = totalProfit - prevProfit;
                const pct = Math.round((diff / Math.abs(prevProfit)) * 100);
                const isUp = diff >= 0;

                growthCard.innerHTML = `
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div class="flex items-start space-x-3.5">
                            <div class="w-12 h-12 rounded-2xl ${isUp ? 'bg-[#DCECE4] text-[#1E6B4B]' : 'bg-[#FFEDD5] text-[#C2410C]'} flex items-center justify-center text-2xl shrink-0">
                                ${isUp ? '🚀' : '⚠️'}
                            </div>
                            <div>
                                <span class="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${isUp ? 'bg-[#DCECE4] text-[#1E6B4B]' : 'bg-[#FFEDD5] text-[#C2410C]'}">
                                    ${isUp ? `Earning ${pct}% More!` : `Down ${Math.abs(pct)}% vs ${prevTitle}`}
                                </span>
                                <h3 class="font-bold text-lg text-[#1B362D] mt-1">
                                    ${isUp 
                                        ? `Yes! Mysa Café earned ₹${diff} more ${periodTitle} compared to ${prevTitle}.` 
                                        : `Earnings dipped by ₹${Math.abs(diff)} ${periodTitle} compared to ${prevTitle}.`}
                                </h3>
                                <p class="text-xs sm:text-sm text-[#546E64] mt-0.5">
                                    Current ${periodTitle} profit: <strong>₹${totalProfit}</strong> vs ${prevTitle}: <strong>₹${prevProfit}</strong>.
                                </p>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                growthCard.innerHTML = `
                    <div class="flex items-center space-x-3.5">
                        <div class="w-12 h-12 rounded-2xl bg-[#DCECE4] text-[#1B362D] flex items-center justify-center text-2xl shrink-0">🌿</div>
                        <div>
                            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#DCECE4] text-[#1B362D]">Steady Growth</span>
                            <h3 class="font-bold text-lg text-[#1B362D] mt-1">Total ${periodTitle} profit is ₹${totalProfit}</h3>
                            <p class="text-xs sm:text-sm text-[#546E64]">Keep closing your days to compare week-over-week and month-over-month progress!</p>
                        </div>
                    </div>
                `;
            }

            // Render Bar Chart
            const chartContainer = document.getElementById('trendChartContainer');
            const maxAbsProfit = Math.max(100, ...recentSlice.map(d => Math.abs(d.profit)));

            chartContainer.innerHTML = recentSlice.map(d => {
                const heightPct = Math.max(12, Math.round((Math.abs(d.profit) / maxAbsProfit) * 100));
                const isProfit = d.profit >= 0;
                const barColor = isProfit ? 'bg-[#2E7D5B] hover:bg-[#1B362D]' : 'bg-[#C2410C] hover:bg-[#9A3412]';
                const isToday = d.label === 'Today';

                return `
                    <div class="flex-1 min-w-[28px] flex flex-col items-center group h-full justify-end">
                        <div class="text-[11px] font-bold num-font mb-1.5 opacity-80 group-hover:opacity-100 ${isProfit ? 'text-[#1E6B4B]' : 'text-[#C2410C]'}">
                            ${isProfit ? `+₹${d.profit}` : `-₹${Math.abs(d.profit)}`}
                        </div>
                        <div class="w-full max-w-[36px] rounded-t-xl transition-all duration-300 ${barColor} ${isToday ? 'ring-2 ring-[#E6B86A]' : ''}" 
                             style="height: ${heightPct}%"
                             title="${escapeHTML(d.label)}: Sales ₹${d.revenue} | Profit ₹${d.profit}">
                        </div>
                        <div class="text-[10px] font-bold mt-2 truncate max-w-[44px] ${isToday ? 'text-[#1B362D] underline' : 'text-[#546E64]'}">
                            ${escapeHTML(d.label)}
                        </div>
                    </div>
                `;
            }).join('');

            // Render History Table (Newest First)
            const historyTbody = document.getElementById('historyTableBody');
            const reversed = [...recentSlice].reverse();
            historyTbody.innerHTML = reversed.map(d => {
                const isProfit = d.profit >= 0;
                return `
                    <tr class="dyslexic-row">
                        <td class="py-3 px-4 font-bold text-[#1B362D]">
                            ${escapeHTML(d.label)}
                            <span class="block text-[11px] font-normal text-[#546E64]">${d.sticks} sticks</span>
                        </td>
                        <td class="py-3 px-3 text-right num-font font-semibold text-[#1B362D]">₹${d.revenue}</td>
                        <td class="py-3 px-4 text-right num-font font-bold ${isProfit ? 'text-[#1E6B4B]' : 'text-[#C2410C]'}">
                            ${isProfit ? `+₹${d.profit}` : `-₹${Math.abs(d.profit)}`}
                        </td>
                    </tr>
                `;
            }).join('');
        }

        // --- INTERACTIONS & LOGIC ---
        async function updateBrandField(brandId, field, value) {
            const brand = state.brands.find(b => b.id === brandId);
            if (!brand) return;
            const num = parseFloat(value);
            if (Number.isFinite(num) && num >= 0 && (field !== 'bought' || (Number.isInteger(num) && num >= brand.sold))) {
                brand[field] = num;
                if (!await saveState()) return;
                renderAll();
                showToast(`Updated ${brand.name}`);
            }
        }

        function selectSaleBrand(brandId) {
            state.selectedBrandId = brandId;
            renderSaleBrandSelector();
            updateSalePreview();
            renderCustomerTabs();
        }

        function adjustSaleQty(delta) {
            const input = document.getElementById('saleQtyInput');
            let val = parseInt(input.value) || 1;
            val = Math.max(1, val + delta);
            input.value = val;
            updateSalePreview();
        }

        function updateSalePreview() {
            const brand = state.brands.find(b => b.id === state.selectedBrandId);
            const qty = Math.max(1, parseInt(document.getElementById('saleQtyInput').value) || 1);
            const total = brand ? brand.sellPrice * qty : 0;

            document.getElementById('previewTotalTab').textContent = `₹${total}`;
            document.getElementById('previewTotalCash').textContent = `₹${total}`;
        }

        function handleCustomerSelectChange() {
            const select = document.getElementById('saleCustomerSelect');
            const newWrapper = document.getElementById('newCustomerInputWrapper');
            const btnTab = document.getElementById('btnAddToTab');

            if (select.value === 'new_customer') {
                newWrapper.classList.remove('hidden');
                document.getElementById('newCustomerNameInput').focus();
                btnTab.disabled = false;
                btnTab.classList.remove('opacity-50', 'cursor-not-allowed');
            } else if (select.value === 'walkin') {
                newWrapper.classList.add('hidden');
                btnTab.disabled = true;
                btnTab.classList.add('opacity-50', 'cursor-not-allowed');
            } else {
                newWrapper.classList.add('hidden');
                btnTab.disabled = false;
                btnTab.classList.remove('opacity-50', 'cursor-not-allowed');
            }
        }

        async function recordSale(paymentMode) {
            const brand = state.brands.find(b => b.id === state.selectedBrandId);
            if (!brand) return;

            const qty = Math.max(1, parseInt(document.getElementById('saleQtyInput').value) || 1);
            if (qty > brand.bought - brand.sold) return showToast('There is not enough stock.', 'error');
            const amount = brand.sellPrice * qty;
            const select = document.getElementById('saleCustomerSelect');
            let customerId = select.value;
            let customerName = 'Walk-in';

            if (customerId === 'new_customer') {
                const rawName = document.getElementById('newCustomerNameInput').value.trim();
                if (!rawName) {
                    showToast("Please type your friend's name first!", 'error');
                    document.getElementById('newCustomerNameInput').focus();
                    return;
                }
                let existing = state.customers.find(c => c.name.toLowerCase() === rawName.toLowerCase());
                if (existing) {
                    customerId = existing.id;
                    customerName = existing.name;
                } else {
                    const newCust = {
                        id: 'c_' + crypto.randomUUID(),
                        name: rawName,
                        balance: 0,
                        items: []
                    };
                    state.customers.push(newCust);
                    customerId = newCust.id;
                    customerName = newCust.name;
                }
                document.getElementById('newCustomerNameInput').value = '';
            } else if (customerId !== 'walkin') {
                const cust = state.customers.find(c => c.id === customerId);
                if (cust) customerName = cust.name;
            }

            if (paymentMode === 'tab' && customerId === 'walkin') {
                showToast('Select a friend to put on a tab', 'error');
                return;
            }

            const saleId = 'log_' + crypto.randomUUID();
            brand.sold += qty;

            if (paymentMode === 'tab') {
                const cust = state.customers.find(c => c.id === customerId);
                if (cust) {
                    cust.balance += amount;
                    cust.items.push({ saleId, brandId: brand.id, brandName: brand.name, qty, amount });
                }
            }

            const now = new Date();
            const timeStr = timeLabel();
            state.logs.unshift({
                id: saleId,
                time: timeStr,
                type: paymentMode,
                customerId: customerId,
                customerName: customerName,
                brandId: brand.id,
                qty: qty,
                cost: qty * brand.buyPrice,
                description: `${qty}× ${brand.name}`,
                amount: amount
            });

            document.getElementById('saleQtyInput').value = 1;

            if (!await saveState()) return;
            renderAll();
            
            if (customerId !== 'walkin') {
                document.getElementById('saleCustomerSelect').value = customerId;
                handleCustomerSelectChange();
            }

            showToast(
                paymentMode === 'tab' 
                ? `Added ₹${amount} (${qty}× ${brand.name}) to ${customerName}'s tab`
                : `Logged ₹${amount} cash sale (${qty}× ${brand.name})`
            );
        }

        async function quickAddOneToCustomer(customerId) {
            const brand = state.brands.find(b => b.id === state.selectedBrandId) || state.brands[0];
            const customer = state.customers.find(c => c.id === customerId);
            if (!brand || !customer) return;

            if (brand.sold >= brand.bought) return showToast('This brand is out of stock.', 'error');
            const saleId = 'log_' + crypto.randomUUID();
            brand.sold += 1;
            customer.balance += brand.sellPrice;
            customer.items.push({ saleId, brandId: brand.id, brandName: brand.name, qty: 1, amount: brand.sellPrice });

            const timeStr = timeLabel();
            state.logs.unshift({
                id: saleId,
                time: timeStr,
                type: 'tab',
                customerId: customer.id,
                customerName: customer.name,
                brandId: brand.id,
                qty: 1,
                cost: brand.buyPrice,
                description: `1× ${brand.name}`,
                amount: brand.sellPrice
            });

            if (!await saveState()) return;
            renderAll();
            showToast(`+1 ${brand.name} added to ${customer.name}`);
        }

        async function settleCustomerTab(customerId) {
            const customer = state.customers.find(c => c.id === customerId);
            if (!customer || customer.balance <= 0) return;

            const settledAmount = customer.balance;
            state.settledCashToday += settledAmount;

            const timeStr = timeLabel();
            state.logs.unshift({
                id: 'log_' + crypto.randomUUID(),
                time: timeStr,
                type: 'settlement',
                customerId: customer.id,
                customerName: customer.name,
                description: `Settled full tab`,
                amount: settledAmount
            });

            customer.balance = 0;
            customer.items = [];

            if (!await saveState()) return;
            renderAll();
            showToast(`Settled ₹${settledAmount} from ${customer.name}!`);
        }

        async function undoLogEntry(logId) {
            const idx = state.logs.findIndex(l => l.id === logId);
            if (idx === -1) return;

            const log = state.logs[idx];
            if (log.type === 'settlement' || !confirm('Undo this sale?')) return;
            const customer = state.customers.find(c => c.id === log.customerId);
            const itemIdx = customer?.items.findIndex(i => i.saleId === log.id) ?? -1;
            if (log.type === 'tab' && itemIdx < 0) return showToast('This tab entry has already been paid.', 'error');
            
            if (log.brandId && log.qty) {
                const brand = state.brands.find(b => b.id === log.brandId);
                if (brand) {
                    brand.sold = Math.max(0, brand.sold - log.qty);
                }
            }

            if (log.type === 'tab' && log.customerId) {
                const cust = state.customers.find(c => c.id === log.customerId);
                if (cust) {
                    cust.balance = Math.max(0, cust.balance - log.amount);
                    if (itemIdx !== -1) cust.items.splice(itemIdx, 1);
                }
            }

            state.logs.splice(idx, 1);
            if (!await saveState()) return;
            renderAll();
            showToast('Entry undone');
        }

        // --- MODALS & HELPERS ---
        function openAddBrandModal() {
            document.getElementById('modalBrandName').value = '';
            document.getElementById('addBrandModal').classList.remove('hidden');
            document.getElementById('addBrandModal').classList.add('flex');
            document.getElementById('modalBrandName').focus();
        }

        async function saveNewBrand() {
            const name = document.getElementById('modalBrandName').value.trim();
            const bought = parseInt(document.getElementById('modalBrandBought').value) || 0;
            const buyPrice = parseFloat(document.getElementById('modalBrandBuyPrice').value) || 0;
            const sellPrice = parseFloat(document.getElementById('modalBrandSellPrice').value) || 0;

            if (!name) {
                showToast('Please enter a brand name', 'error');
                return;
            }

            const newBrand = {
                id: 'b_' + crypto.randomUUID(),
                name,
                bought,
                buyPrice,
                sellPrice,
                sold: 0
            };

            state.brands.push(newBrand);
            state.selectedBrandId = newBrand.id;
            if (!await saveState()) return;
            renderAll();
            closeModal('addBrandModal');
            showToast(`Added ${name}`);
        }

        function openAddCustomerModal() {
            document.getElementById('modalCustomerName').value = '';
            document.getElementById('addCustomerModal').classList.remove('hidden');
            document.getElementById('addCustomerModal').classList.add('flex');
            document.getElementById('modalCustomerName').focus();
        }

        async function saveNewCustomer() {
            const name = document.getElementById('modalCustomerName').value.trim();
            if (!name) {
                showToast("Please enter a friend's name", 'error');
                return;
            }

            const exists = state.customers.some(c => c.name.toLowerCase() === name.toLowerCase());
            if (exists) {
                showToast('This friend already has a tab!', 'error');
                return;
            }

            state.customers.push({
                id: 'c_' + crypto.randomUUID(),
                name,
                balance: 0,
                items: []
            });

            if (!await saveState()) return;
            renderAll();
            closeModal('addCustomerModal');
            showToast(`Opened tab for ${name}`);
        }

        function closeModal(id) {
            const el = document.getElementById(id);
            el.classList.add('hidden');
            el.classList.remove('flex');
        }

        function exportSummary() {
            const dateStr = new Date().toLocaleDateString('en-IN');
            const m = getTodayMetrics();
            let lines = [`*MYSA CAFÉ — SMOKE & TAB REPORT (${dateStr})*`, ``];
            
            lines.push(`*STOCK & SALES:*`);
            state.brands.forEach(b => {
                const rev = b.sold * b.sellPrice;
                lines.push(`• ${b.name}: Sold ${b.sold}/${b.bought} (₹${rev})`);
            });

            lines.push(``);
            lines.push(`*TOTAL SALES:* ₹${m.totalRevenue}`);
            lines.push(`*VERDICT:* ${m.netProfit >= 0 ? `PROFIT +₹${m.netProfit} 🎉` : `LOSS -₹${Math.abs(m.netProfit)} 📉`}`);

            const pendingCustomers = state.customers.filter(c => c.balance > 0);
            if (pendingCustomers.length > 0) {
                lines.push(``);
                lines.push(`*OPEN FRIEND TABS:*`);
                pendingCustomers.forEach(c => {
                    lines.push(`• ${c.name}: ₹${c.balance}`);
                });
            }

            const text = lines.join('\n');
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                showToast('Mysa Café report copied to clipboard!');
            } catch (err) {
                showToast('Could not copy report', 'error');
            }
            document.body.removeChild(textarea);
        }

        function showToast(message, type = 'success') {
            const container = document.getElementById('toastContainer');
            const toast = document.createElement('div');
            const bgClass = type === 'error' ? 'bg-[#C2410C] text-white' : 'bg-[#1B362D] text-[#FAF7F2] border border-[#4D7A6B]';
            toast.className = `${bgClass} px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold flex items-center space-x-2 transform transition-all duration-300 translate-y-2 opacity-0`;
            toast.innerHTML = `<span>${escapeHTML(message)}</span>`;
            
            container.appendChild(toast);
            requestAnimationFrame(() => {
                toast.classList.remove('translate-y-2', 'opacity-0');
            });

            setTimeout(() => {
                toast.classList.add('opacity-0', 'translate-y-2');
                setTimeout(() => toast.remove(), 300);
            }, 2600);
        }

        function escapeHTML(str) {
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        window.onload = initApp;
    