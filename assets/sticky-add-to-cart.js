/**
 * Sticky add-to-cart bar for the main-product section (based on Horizon's).
 *
 * - Shows once the main buy buttons scroll out of view; hides near the footer.
 * - Option radios drive the main variant picker; the bar re-renders from the
 *   section HTML in Dawn's `variantChange` pubsub event.
 * - The add button clicks the main add-to-cart button, so product-form.js does the add.
 * - Stays visible for sold-out/unavailable variants so the shopper can switch back.
 *
 * Keep this file free of top-level const/let/class: Dawn re-executes the script tag
 * (quick-add, product swap) and a redeclared binding throws.
 */
if (!customElements.get("sticky-add-to-cart")) {
  customElements.define(
    "sticky-add-to-cart",
    class StickyAddToCart extends HTMLElement {
      static EVENTS = {
        productSelect: "shopify:product:select",
        cartLinesUpdate: "shopify:cart:lines-update",
        cartError: "shopify:cart:error",
      };

      #isStuck = false;
      #hiddenByBottom = false;
      #focusOptionValueId = null;
      /** @type {AbortController | null} */
      #abortController = null;

      connectedCallback() {
        // New controller per connection so listeners survive the element being moved.
        this.#abortController = new AbortController();
        const { signal } = this.#abortController;

        this.sectionId = this.dataset.section;
        this.bar = this.querySelector(".sticky-add-to-cart__bar");
        this.button = this.querySelector("[data-sticky-button]");
        this.spinner = this.querySelector(".sticky-add-to-cart__spinner");

        this.button.addEventListener("click", this.#handleAddToCartClick, {
          signal,
        });
        // Delegated because the options markup is replaced on every variant change.
        this.addEventListener("change", this.#handleOptionChange, { signal });

        this.closest(".shopify-section")?.addEventListener(
          StickyAddToCart.EVENTS.productSelect,
          this.#handleProductSelect,
          { signal },
        );
        document.addEventListener(
          StickyAddToCart.EVENTS.cartLinesUpdate,
          this.#handleCartComplete,
          { signal },
        );
        document.addEventListener(
          StickyAddToCart.EVENTS.cartError,
          this.#handleCartComplete,
          { signal },
        );
        // Capture phase: custom.js stops quantity `change` from bubbling past <quantity-input>.
        document.addEventListener("change", this.#handleQuantityChange, {
          capture: true,
          signal,
        });

        this.unsubscribers = [
          subscribe(PUB_SUB_EVENTS.variantChange, ({ data }) =>
            this.#handleVariantChange(data),
          ),
          subscribe(PUB_SUB_EVENTS.cartUpdate, () => this.#setLoading(false)),
          subscribe(PUB_SUB_EVENTS.cartError, () => this.#setLoading(false)),
        ];

        this.#setupIntersectionObservers();
        this.#updateQuantity();
      }

      disconnectedCallback() {
        this.#abortController?.abort();
        this.#abortController = null;
        this.unsubscribers?.forEach((unsubscribe) => unsubscribe());
        this.buyButtonsObserver?.disconnect();
        this.footerObserver?.disconnect();
      }

      get #mainButton() {
        return document.getElementById(`ProductSubmitButton-${this.sectionId}`);
      }

      get #mainVariantSelects() {
        return document.getElementById(`variant-selects-${this.sectionId}`);
      }

      get #mainVariantInput() {
        return document.querySelector(
          `#product-form-${this.sectionId} input[name="id"]`,
        );
      }

      get #mainQuantityInput() {
        return document.getElementById(`Quantity-${this.sectionId}`);
      }

      // Fires synchronously on every main-picker change, including ones made from the bar.
      #handleProductSelect = (event) => {
        const variantSelects = event.target.closest?.("variant-selects");
        // Ignore pickers in quick-add modals / product cards within this section.
        if (!variantSelects || variantSelects !== this.#mainVariantSelects) {
          return;
        }

        this.#syncOptionsFromPicker();

        event.promise
          ?.then(({ variant } = {}) => {
            // Dawn doesn't publish variantChange for unavailable combinations.
            if (variant === null) {
              this.#setUnavailable();
            }
          })
          .catch((error) => {
            if (error?.name === "AbortError") {
              return;
            }
            // eslint-disable-next-line no-console -- surface variant fetch errors for debugging
            console.warn("[sticky-add-to-cart] product select failed:", error);
          });
      };

      #handleVariantChange({ sectionId, html, variant }) {
        if (sectionId !== this.sectionId || !html) {
          return;
        }

        const source = html.getElementById(`StickyAddToCart-${this.sectionId}`);
        if (!source || source.dataset.productId !== this.dataset.productId) {
          return;
        }

        // Quick-add modals publish with the same section id; only follow the main form.
        const mainInput = this.#mainVariantInput;
        if (variant && mainInput && String(variant.id) !== mainInput.value) {
          return;
        }

        this.#updateFromSource(source);
      }

      // Standard Events cart events; Dawn's pubsub cart events are a fallback for when
      // the Standard Events module hasn't loaded.
      #handleCartComplete = (event) => {
        const done = () => this.#setLoading(false);
        if (event.promise instanceof Promise) {
          event.promise.then(done, done);
        } else {
          done();
        }
      };

      #handleQuantityChange = (event) => {
        if (event.target === this.#mainQuantityInput) {
          this.#updateQuantity();
        }
      };

      #updateQuantity() {
        const quantityEl = this.querySelector("[data-sticky-quantity]");
        if (!quantityEl) {
          return;
        }
        const quantity =
          parseInt(this.#mainQuantityInput?.value ?? "1", 10) || 1;
        const show = quantity > 1 && !this.button.disabled;
        quantityEl.textContent = show ? `(${quantity})` : "";
        quantityEl.hidden = !show;
      }

      #syncOptionsFromPicker() {
        const picker = this.#mainVariantSelects;
        if (!picker) {
          return;
        }
        const selected = new Set(
          Array.from(
            picker.querySelectorAll(
              "fieldset input:checked, select option:checked",
            ),
            (input) => input.dataset.optionValueId,
          ),
        );
        this.querySelectorAll(
          "[data-sticky-options] input[data-option-value-id]",
        ).forEach((input) => {
          input.checked = selected.has(input.dataset.optionValueId);
        });
      }

      #setUnavailable() {
        const picker = this.#mainVariantSelects;
        const title = this.querySelector("[data-sticky-title]");
        const note = this.querySelector("[data-sticky-note]");
        const label = this.querySelector("[data-sticky-button-label]");

        const selectedValues = picker
          ? Array.from(
              picker.querySelectorAll(
                "fieldset input:checked, select option:checked",
              ),
              (input) => input.value,
            ).filter(Boolean)
          : [];
        if (title && selectedValues.length) {
          const name = title.dataset.productName || "";
          title.textContent = name
            ? `${name} · ${selectedValues.join(" / ")}`
            : selectedValues.join(" / ");
        }
        if (note) {
          note.hidden = true;
        }
        if (label) {
          label.textContent =
            window.variantStrings?.unavailable ?? label.textContent;
        }
        this.button.disabled = true;
        this.#setLoading(false);
        this.#updateQuantity();
      }

      #setupIntersectionObservers() {
        const buyButtons = document.querySelector(
          `#product-form-${this.sectionId} .product-form__buttons`,
        );
        const footer =
          document.querySelector(".shopify-section-group-footer-group") ??
          document.querySelector("footer");
        if (!buyButtons || !footer) {
          return;
        }

        const isAboveViewport = (element) => {
          const rect = element.getBoundingClientRect();
          return rect.bottom < 0 || rect.top < 0;
        };

        // Show only once the buy buttons are above the viewport, not before they're reached.
        this.buyButtonsObserver = new IntersectionObserver(([entry]) => {
          if (
            !entry.isIntersecting &&
            !this.#isStuck &&
            isAboveViewport(entry.target)
          ) {
            this.#show();
          } else if (entry.isIntersecting && this.#isStuck) {
            this.#hiddenByBottom = false;
            this.#hide();
          }
        });

        // Hide near the footer so the bar never covers it.
        this.footerObserver = new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting && this.#isStuck) {
              this.#hiddenByBottom = true;
              this.#hide();
            } else if (
              !entry.isIntersecting &&
              this.#hiddenByBottom &&
              isAboveViewport(buyButtons)
            ) {
              this.#hiddenByBottom = false;
              this.#show();
            }
          },
          { rootMargin: "200px 0px 0px 0px" },
        );

        this.buyButtonsObserver.observe(buyButtons);
        this.footerObserver.observe(footer);
      }

      #show() {
        this.#isStuck = true;
        this.bar.dataset.stuck = "true";
        this.bar.inert = false;
      }

      #hide() {
        // `inert` would drop focus to <body>; move it to the main button, now in view.
        if (this.bar.contains(document.activeElement)) {
          this.#mainButton?.focus({ preventScroll: true });
        }
        this.#isStuck = false;
        this.bar.dataset.stuck = "false";
        this.bar.inert = true;
      }

      #handleAddToCartClick = () => {
        const mainButton = this.#mainButton;
        if (
          !mainButton ||
          mainButton.disabled ||
          mainButton.getAttribute("aria-disabled") === "true"
        ) {
          return;
        }
        this.#setLoading(true);
        mainButton.click();
      };

      // Selects the matching main-picker input so Dawn's normal variant flow runs.
      #handleOptionChange = (event) => {
        const option = event.target;
        if (
          !(option instanceof HTMLInputElement) ||
          !option.matches("[data-sticky-options] input[data-option-value-id]")
        ) {
          return;
        }

        const mainInput = this.#mainVariantSelects?.querySelector(
          `[data-option-value-id="${option.dataset.optionValueId}"]`,
        );
        if (!mainInput || mainInput.checked || mainInput.selected) {
          this.#syncOptionsFromPicker();
          return;
        }

        this.#focusOptionValueId = option.dataset.optionValueId;

        const productInfo = this.closest("product-info");
        if (productInfo) {
          productInfo.skipOptionFocus = true;
        }

        if (mainInput.tagName === "OPTION") {
          mainInput.selected = true;
          mainInput
            .closest("select")
            .dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          mainInput.click();
        }
      };

      /** @param {Element} source - This bar from the re-rendered section HTML. */
      #updateFromSource(source) {
        this.button.disabled = source
          .querySelector("[data-sticky-button]")
          .hasAttribute("disabled");

        [
          "[data-sticky-title]",
          "[data-sticky-note]",
          "[data-sticky-button-label]",
          "[data-sticky-image]",
          "[data-sticky-options]",
        ].forEach((selector) => {
          const from = source.querySelector(selector);
          const to = this.querySelector(selector);
          if (!from || !to) {
            return;
          }
          to.innerHTML = from.innerHTML;
          to.hidden = from.hidden;
        });

        this.#updateQuantity();

        // The focused radio was just replaced; restore focus to its new copy.
        if (this.#focusOptionValueId) {
          this.querySelector(
            `[data-sticky-options] [data-option-value-id="${this.#focusOptionValueId}"]`,
          )?.focus({ preventScroll: true });
          this.#focusOptionValueId = null;
        }
      }

      #setLoading(loading) {
        this.button.classList.toggle("loading", loading);
        this.spinner?.classList.toggle("hidden", !loading);
      }
    },
  );
}
