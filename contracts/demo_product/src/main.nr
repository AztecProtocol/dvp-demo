use aztec::macros::aztec;

#[aztec]
pub contract DemoProduct {
    use aztec::{
        macros::{functions::{external, initializer, view}, storage::storage},
        protocol::traits::{Deserialize, Packable, Serialize},
        state_vars::PublicImmutable,
    };

    global ADVANCE_PERCENT_OF_THE_LENDING_CONTRACT: u128 = 80;

    #[derive(Deserialize, Packable, Serialize)]
    pub struct Product {
        pub principal: u128,
        pub face: u128,
        pub debtor_funding: u128,
        pub scd_funding: u128,
        pub commitment: u128,
        pub fidc_funding: u128,
        pub lender_commitment: u128,
        pub loan_fee: u128,
        pub runs: u32,
    }

    #[storage]
    struct Storage<Context> {
        product: PublicImmutable<Product, Context>,
    }

    #[external("public")]
    #[initializer]
    fn constructor(product: Product) {
        assert(product.runs > 0);
        assert(product.face >= product.principal);
        assert(product.debtor_funding >= (product.face - product.principal) * product.runs as u128);
        assert(product.commitment >= (product.face * 100 / 109) * product.runs as u128);
        let advance = product.face * ADVANCE_PERCENT_OF_THE_LENDING_CONTRACT / 100;
        assert(product.lender_commitment >= advance * product.runs as u128);
        assert(product.fidc_funding >= product.loan_fee);
        self.storage.product.initialize(product);
    }

    #[external("public")]
    #[view]
    fn get_product() -> Product {
        self.storage.product.read()
    }
}
