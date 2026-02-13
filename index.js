const express = require("express");
const cors = require("cors");
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
require("dotenv").config();
const stripe = require('stripe')(process.env.Stripe_secrete);
const app = express();
const port = process.env.PORT || 3000;

app.use(cors({
    origin: [
        'http://localhost:5173',
        'https://nextgennexus-50e37.web.app',
        'https://nextgennexus-50e37.firebaseapp.com'
    ],
    credentials: true
}));
app.use(express.json());
app.use(cookieParser());

const verifyToken = async (req, res, next) => {
    if (!req.headers.authorization) {
        return res.status(401).send({ message: 'unauthorized access' });
    }
    const token = req.headers.authorization.split(' ')[1];
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
            return res.status(401).send({ message: 'unauthorized access' })
        }
        req.decoded = decoded;
        next();
    });
}

const uri = `mongodb+srv://${process.env.db_name}:${process.env.db_password}@cluster0.qp0botc.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
});

async function run() {
    try {
        const productsCollection = client.db("nextGenNexus").collection("products");
        const usersCollection = client.db("nextGenNexus").collection("users");
        const reactsCollection = client.db("nextGenNexus").collection("reacts");
        const reviewsCollection = client.db("nextGenNexus").collection("reviews");
        const couponsCollection = client.db("nextGenNexus").collection("coupons");
        const paymentsCollection = client.db("nextGenNexus").collection("payments");

        // auth api
        app.post("/jwt", async (req, res) => {
            const user = req.body;
            const accessToken = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, { expiresIn: '1h' })
            res.send({ accessToken })
        })

        // api to verify admin
        const verifyAdmin = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email: email };
            const user = await usersCollection.findOne(query);
            const isAdmin = user?.designation === 'admin';
            if (!isAdmin) {
                return res.status(403).send({ message: 'forbidden access' });
            }
            next();
        }

        // api to verify moderator
        const verifyModerator = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email: email };
            const user = await usersCollection.findOne(query);
            const isModerator = user?.designation === 'moderator';
            if (!isModerator) {
                return res.status(403).send({ message: 'forbidden access' });
            }
            next();
        }

        // api to check admin
        app.get('/users/checkAdmin/:email', verifyToken, async (req, res) => {
            const email = req.params.email;
            if (email !== req.decoded.email) {
                return res.status(403).send({ message: 'forbidden access' })
            }

            const query = { email: email };
            const user = await usersCollection.findOne(query);
            let admin = false;
            if (user) {
                admin = user?.designation === 'admin';
            }
            res.send({ admin });
        })

        // api to check moderator
        app.get('/users/checkModerator/:email', verifyToken, async (req, res) => {
            const email = req.params.email;
            if (email !== req.decoded.email) {
                return res.status(403).send({ message: 'forbidden access' })
            }

            const query = { email: email };
            const user = await usersCollection.findOne(query);
            let moderator = false;
            if (user) {
                moderator = user?.designation === 'moderator';
            }
            res.send({ moderator });
        })

        // api to find designation of user
        app.get('/users/checkDesignation/:email', verifyToken, async (req, res) => {
            const email = req.params.email;
            if (email !== req.decoded.email)
                return res.status(403).send({ message: 'forbidden access' })

            const query = { email: email };
            const user = await usersCollection.findOne(query);
            if (user) {
                if (user?.designation === 'admin')
                    res.send({ designation: 'admin' });
                else if (user?.designation === 'moderator')
                    res.send({ designation: 'moderator' });
                else
                    res.send({ designation: 'user' });
            }
        })


        // payment api 


        app.post("/create-payment-intent", async (req, res) => {
            const { price } = req.body;
            const amount = parseInt(100 * price);

            const paymentIntent = await stripe.paymentIntents.create({
                amount: amount,
                currency: 'usd',
                payment_method_types: ['card']
            });

            res.send({
                clientSecret: paymentIntent.client_secret
            })
        })

        // api to insert payment data in database
        app.post("/savePaymentInfo", async (req, res) => {
            const info = req.body;
            const result = await paymentsCollection.insertOne(info);
            res.send(result);
        })

        // api to update users subscription status
        app.patch("/updateUserSubscription/:id", async (req, res) => {
            const id = req.params.id;
            const filter = { uid: id };
            const updateDoc = { $set: { subscription: "subscribed" } };
            const result = await usersCollection.updateOne(filter, updateDoc);
            res.send(result);
        })


        // api to get featured and trending products for home page
        app.get("/products", async (req, res) => {
            const que = req.query;
            const query1 = { status: que.status };
            const featuredProducts = await productsCollection.find(query1).sort({ creation_time: -1 }).limit(4).toArray();
            const trendingProducts = await productsCollection.find().sort({ upvote_count: -1 }).limit(6).toArray();
            const products = { featuredProducts, trendingProducts };
            res.send(products);
        });

        // api to get specific product added by user
        app.get("/userProducts/:email", async (req, res) => {
            const email = req.params.email;
            const query = { "product_owner_info.owner_email": email };
            const products = await productsCollection.find(query).toArray();
            res.send(products);
        })

        // api too add new product
        app.post("/addNewProduct", async (req, res) => {
            const product = req.body;
            product.creation_time = new Date(product.creation_time)
            const result = await productsCollection.insertOne(product);
            res.send(result);
        })

        // api to delete a product by user they have added
        app.delete("/deleteProducts/product", async (req, res) => {
            const id = req.query.id;
            const email = req.query.email;
            const query = { "_id": new ObjectId(id) };
            const result = await productsCollection.deleteOne(query);
            res.send(result);
        })

        // api to get product details
        app.get("/products/:id", async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const product = await productsCollection.findOne(query);
            res.send(product);
        })

        // vote count
        app.patch("/product/updateUpvote/:id", async (req, res) => {
            const id = req.params.id;
            const upvote = req.body.updatedUpvote;
            const query = { _id: new ObjectId(id) };
            const updatedDoc = { $set: { upvote_count: upvote } };
            const result = await productsCollection.updateOne(query, updatedDoc);
            res.send(result);
        });

        // store users liked products in database
        app.post("/createUsersInteraction", async (req, res) => {
            const data = req.body;
            const result = await reactsCollection.insertOne(data)
            res.send(result);
        })

        // check previous react 
        app.get("/reacts/checkPreviousReact", async (req, res) => {
            const { product_id, user_email } = req.query;
            const reaction = await reactsCollection.findOne({ product_id: product_id, user_email: user_email });

            if (reaction)
                res.send({ availability: true })
            else
                res.send({ availability: false })
        })

        // store review to database
        app.post("/postReview", async (req, res) => {
            const data = req.body;
            const result = await reviewsCollection.insertOne(data);
            res.send(result);
        })

        // get reviews by id
        app.get("/reviews/:id", async (req, res) => {
            const id = req.params.id;
            const query = { product_id: id };
            const result = await reviewsCollection.find(query).toArray();
            res.send(result)
        })

        // api to insert new user in database
        app.post("/createUsers", async (req, res) => {
            const user = req.body;
            const query = { uid: user.uid };
            const userExists = await usersCollection.findOne(query);

            if (userExists)
                return res.send({ message: 'user already exists', insertedId: null })

            const result = await usersCollection.insertOne(user);
            res.send(result);
        })

        // api to count total product
        app.get("/ProductsCount", async (req, res) => {
            const count = await productsCollection.countDocuments({ status: { $nin: ["pending", "rejected"] } });
            res.send({ count });
        })

        // api to filter foods according to page number and items per page
        app.get("/productsPerPage", async (req, res) => {
            const page = parseInt(req.query.page);
            const itemsPerPage = parseInt(req.query.size);
            const cursor = productsCollection.find({ status: { $nin: ["pending", "rejected"] } }).skip(itemsPerPage * page).limit(itemsPerPage);
            const foods = await cursor.toArray();
            res.send(foods);
        })

        // search products
        app.get('/searchProducts', async (req, res) => {
            const query = req.query.productName;
            const foods = await productsCollection.find({ product_name: { $regex: query, $options: 'i' }, status: { $nin: ["pending", "rejected"] } }).toArray();
            res.send(foods);
        })

        // api to make report product
        app.patch("/reportProduct/:id", async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { status: "reported" }
            };
            const result = await productsCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // check coupon code
        app.get("/checkCoupon", async (req, res) => {
            const couponCode = req.query.code;
            const coupon = await couponsCollection.findOne({ coupon_code: couponCode })
            if (coupon) {
                res.send({ message: "coupon is valid", discount: parseInt(coupon.discount_amount) });
            } else {
                res.send({ message: "coupon is not valid", discount: 0 });
            }
        })

        // api to get user data
        app.get("/getUserInfo/:id", async (req, res) => {
            const id = req.params.id;
            const user = await usersCollection.findOne({ uid: id });
            res.send(user);
        })

        // api to get coupons for homepage
        app.get('/coupons', async (req, res) => {
            const cursor = couponsCollection.find().limit(4);
            const coupons = await cursor.toArray();
            res.send(coupons);
        })



        // admin apis


        // api to load all users
        app.get("/users", verifyToken, verifyAdmin, async (req, res) => {
            const users = await usersCollection.aggregate([
                {
                    $addFields: {
                        designationWeight: {
                            $switch: {
                                branches: [
                                    { case: { $eq: ["$designation", "admin"] }, then: 1 },
                                    { case: { $eq: ["$designation", "moderator"] }, then: 2 }
                                ],
                                default: 3
                            }
                        }
                    }
                },
                {
                    $sort: { designationWeight: 1 }
                },
                {
                    $project: { designationWeight: 0 }
                }
            ]).toArray();
            res.send(users);
        })

        // api to make admin
        app.patch("/makeAdmin/:id", verifyToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { designation: "admin" }
            };
            const result = await usersCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api to make moderator
        app.patch("/makeModerator/:id", verifyToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { designation: "moderator" }
            };
            const result = await usersCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api too get coupons
        app.get('/coupons', verifyToken, verifyAdmin, async (req, res) => {
            const cursor = await couponsCollection.find().toArray();
            res.send(cursor);
        });

        // api to show admin dashboard data
        app.get('/adminDashboardData', verifyToken, verifyAdmin, async (req, res) => {
            const usersCount = await usersCollection.countDocuments();
            const productsCount = await productsCollection.countDocuments();
            const reviewsCount = await reviewsCollection.countDocuments();
            const data = { usersCount, productsCount, reviewsCount };
            res.send({ usersCount, productsCount, reviewsCount });
        })

        // api to update coupon code
        app.put('/updateCoupon/:id', verifyToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const couponCode = req.body;
            const filter = { _id: new ObjectId(id) };
            const options = { upsert: true };
            const updateDoc = {
                $set: couponCode
            };
            const result = await couponsCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api to delete coupon
        app.delete('/deleteCoupon/:id', verifyToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const result = await couponsCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        })

        // api to add coupon 
        app.post('/addCoupon', verifyToken, verifyAdmin, async (req, res) => {
            const coupon = req.body;
            const result = await couponsCollection.insertOne(coupon);
            res.send(result);
        })


        // moderators api


        // api to get review list products
        app.get("/reviewProducts", verifyToken, verifyModerator, async (req, res) => {
            const cursor = await productsCollection.aggregate([
                {
                    $addFields: {
                        statusWeight: {
                            $switch: {
                                branches: [
                                    { case: { $eq: ["$status", "pending"] }, then: 1 },
                                    { case: { $eq: ["$status", "rejected"] }, then: 2 }
                                ],
                                default: 3
                            }
                        }
                    }
                },
                {
                    $sort: { statusWeight: 1 }
                },
                {
                    $project: { statusWeight: 0 }
                }
            ]).toArray();
            res.send(cursor);
        })

        // api to make product accepted
        app.patch("/makeAccepted/:id", verifyToken, verifyModerator, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { status: "approved" }
            };
            const result = await productsCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api to make product featured
        app.patch("/makeFeatured/:id", verifyToken, verifyModerator, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { status: "featured" }
            };
            const result = await productsCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api to reject product
        app.patch("/rejectProduct/:id", verifyToken, verifyModerator, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { status: "rejected" }
            };
            const result = await productsCollection.updateOne(filter, updateDoc);
            res.send(result);
        })

        // api to get reported products
        app.get("/reportedProducts", verifyToken, verifyModerator, async (req, res) => {
            const cursor = await productsCollection.find({ status: "reported" }).toArray();
            res.send(cursor);
        })

        // api to delete reported product by moderator
        app.delete("/deleteReportedProducts/product", async (req, res) => {
            const id = req.query.id;
            const query = { "_id": new ObjectId(id) };
            const result = await productsCollection.deleteOne(query);
            res.send(result);
        })

    } finally {

    }
}
run().catch(console.dir);

app.get("/", (req, res) => {
    res.send("Welcome to NextGenNexus. You are in server side.");
});

app.listen(port, () => {
    console.log(`Running in port no: ${port}`);
});
